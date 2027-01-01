#include "wire.h"
#include <CommonCrypto/CommonDigest.h>
#include <CoreServices/CoreServices.h>
#include <compression.h>
#include <curl/curl.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include <zlib.h>

// The system's libcurl has no brotli, so bodies are unpacked here.
__asm__(".linker_option \"-lz\"\n.linker_option \"-lcompression\"");

typedef struct { uint8_t *p; size_t n, cap; } buf;

static int buf_add(buf *b, const void *p, size_t n) {
  if (!n) return 1;
  if (n > SIZE_MAX / 4 - b->n) return 0;
  if (b->n + n > b->cap) {
    size_t c = b->cap ? b->cap : 16384;
    while (c < b->n + n) c *= 2;
    uint8_t *q = realloc(b->p, c);
    if (!q) return 0;
    b->p = q; b->cap = c;
  }
  memcpy(b->p + b->n, p, n);
  b->n += n;
  return 1;
}

// A body in a stretch of addresses as long as it may get. Only what is written takes memory, and it
// never moves, so a growing body is not copied.
typedef struct { uint8_t *p; size_t n, room, gone; } tape;

static int tape_add(tape *t, const void *p, size_t n, size_t most) {
  if (!n) return 1;
  if (!t->p) {
    size_t page = (size_t)getpagesize(), room = (most + page) / page * page;
    void *q = mmap(NULL, room, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_NORESERVE, -1, 0);
    if (q == MAP_FAILED) return 0;
    t->p = q; t->room = room;
  }
  if (n > t->room - t->n) return 0;
  memcpy(t->p + t->n, p, n);
  t->n += n;
  return 1;
}

static size_t tape_copy(tape *t, uint64_t at, uint8_t *out, size_t n, int take) {
  if (at < t->gone || at >= t->n) return 0;
  size_t left = t->n - (size_t)at;
  if (n > left) n = left;
  memcpy(out, t->p + at, n);
  if (take) {
    size_t to = ((size_t)at + n) / (size_t)getpagesize() * (size_t)getpagesize();
    if (to > t->gone) { munmap(t->p + t->gone, to - t->gone); t->gone = to; }
  }
  return n;
}

static void tape_free(tape *t) { if (t->p && t->room > t->gone) munmap(t->p + t->gone, t->room - t->gone); }

enum { PLAIN, INFLATE, BROTLI };
enum { POKE_EVERY_MS = 66 };

typedef struct {
  CURL *c;
  CURLM *m;
  struct curl_slist *head, *elsewhere; // elsewhere: what may follow a redirect to another origin
  curl_mime *mime;
  pthread_mutex_t mu;                  // body while the thread runs, and the wait for done
  pthread_cond_t ended;
  tape body;
  buf hdr, sent, addr, url;
  char err[CURL_ERROR_SIZE], setup[CURL_ERROR_SIZE];
  int64_t cap, wire, dns, tcp, tls, out, first, total, version, oserr;
  atomic_int refs, started, cancel, done, truncated, status;
  int code;
  int fd, dirty, signs, set_cookie;
  int64_t last_poke;
  FILE *upload;
  char *method, *jar;
  int coding, unpacking, whole;
  z_stream z;
  compression_stream br;
} job;

#define J(h) ((job *)(uintptr_t)(h))
static pthread_once_t once = PTHREAD_ONCE_INIT;
static void init(void) { curl_global_init(CURL_GLOBAL_DEFAULT); }

static char *cstr(const uint8_t *p, size_t n) {
  char *s = malloc(n + 1);
  if (s) { if (n) memcpy(s, p, n); s[n] = 0; }
  return s;
}

static int64_t now_us(void) { return (int64_t)(clock_gettime_nsec_np(CLOCK_UPTIME_RAW) / 1000); }

// Its own copy of a descriptor, so a number the caller closed and reused is never written to.
static int own_fd(int fd) {
  int d = fd < 0 ? -1 : fcntl(fd, F_DUPFD_CLOEXEC, 0);
  if (d >= 0) fcntl(d, F_SETNOSIGPIPE, 1);
  return d;
}

void sd_poke(int32_t fd) { if (fd >= 0) { char b = 1; (void)!write(fd, &b, 1); } }
int64_t sd_drain(int32_t fd) {
  char b[256];
  int64_t all = 0;
  for (ssize_t n; (n = read(fd, b, sizeof b)) > 0;) all += n;
  return all;
}
int32_t sd_isatty(int32_t fd) { return isatty(fd); }

// Pokes when something is new, at most once per POKE_EVERY_MS. Returns how long to sleep at most.
static int tell(job *j) {
  if (!j->dirty || j->fd < 0) return 1000;
  int64_t now = now_us() / 1000, left = j->last_poke + POKE_EVERY_MS - now;
  if (left > 0) return (int)left;
  j->last_poke = now;
  j->dirty = 0;
  sd_poke(j->fd);
  return 1000;
}

static int keep(job *j, const void *p, size_t n) {
  pthread_mutex_lock(&j->mu);
  size_t room = (int64_t)j->body.n < j->cap ? (size_t)(j->cap - (int64_t)j->body.n) : 0;
  int ok = tape_add(&j->body, p, n < room ? n : room, (size_t)j->cap);
  pthread_mutex_unlock(&j->mu);
  j->dirty = 1;
  if (!ok) { strlcpy(j->setup, "There is not enough memory for this body.", sizeof j->setup); return 0; }
  if (n > room) { atomic_store(&j->truncated, 1); return 0; }
  return 1;
}

static int garbled(job *j, const char *what) {
  snprintf(j->setup, sizeof j->setup, "The body says it is %s, but it cannot be unpacked.", what);
  return 0;
}

static int unpack_zlib(job *j, uint8_t *p, size_t n) {
  uint8_t out[65536];
  int fresh = !j->unpacking;
  if (fresh) {
    if (inflateInit2(&j->z, 15 + 32) != Z_OK) return garbled(j, "gzip");
    j->unpacking = 1;
  }
  j->z.next_in = p; j->z.avail_in = (uInt)n;
  while (j->z.avail_in || j->z.avail_out == 0) {
    if (j->whole) {
      // A gzip body can be several in a row. Anything else after the end is padding.
      if (!j->z.avail_in || *j->z.next_in != 0x1f) return 1;
      inflateReset(&j->z); j->whole = 0;
    }
    j->z.next_out = out; j->z.avail_out = sizeof out;
    int r = inflate(&j->z, Z_NO_FLUSH);
    if (r == Z_DATA_ERROR && fresh && !j->z.total_out) {
      // Some servers send "deflate" without its zlib header.
      fresh = 0;
      inflateReset2(&j->z, -15);
      j->z.next_in = p; j->z.avail_in = (uInt)n;
      continue;
    }
    if (r == Z_STREAM_END) j->whole = 1;
    else if (r == Z_BUF_ERROR) return 1;
    else if (r != Z_OK) return garbled(j, "gzip or deflate");
    if (!keep(j, out, sizeof out - j->z.avail_out)) return 0;
  }
  return 1;
}

static int unpack_br(job *j, const uint8_t *p, size_t n) {
  uint8_t out[65536];
  if (!j->unpacking) {
    if (compression_stream_init(&j->br, COMPRESSION_STREAM_DECODE, COMPRESSION_BROTLI) != COMPRESSION_STATUS_OK) return garbled(j, "br");
    j->unpacking = 1;
  }
  j->br.src_ptr = p; j->br.src_size = n;
  do {
    if (j->whole) return 1;
    j->br.dst_ptr = out; j->br.dst_size = sizeof out;
    compression_status r = compression_stream_process(&j->br, 0);
    if (r == COMPRESSION_STATUS_ERROR) return garbled(j, "br");
    if (r == COMPRESSION_STATUS_END) j->whole = 1;
    if (!keep(j, out, sizeof out - j->br.dst_size)) return 0;
  } while (j->br.src_size || j->br.dst_size == 0);
  return 1;
}

static size_t on_body(char *p, size_t s, size_t n, void *u) {
  job *j = u;
  size_t len = s * n;
  if (!len) return 0;
  int ok = j->coding == INFLATE ? unpack_zlib(j, (uint8_t *)p, len)
         : j->coding == BROTLI ? unpack_br(j, (uint8_t *)p, len) : keep(j, p, len);
  return ok ? len : 0;
}

// The value of header `name` in one line, without the space around it; NULL for another header.
static char *value_of(const char *p, size_t n, const char *name) {
  size_t k = strlen(name);
  if (n <= k || p[k] != ':' || strncasecmp(p, name, k)) return NULL;
  for (p += k + 1, n -= k + 1; n && (*p == ' ' || *p == '\t'); p++) n--;
  while (n && strchr(" \t\r\n", p[n - 1])) n--;
  return cstr((const uint8_t *)p, n);
}

static int same_origin(const char *a, const char *b) {
  int same = 0;
  CURLU *x = curl_url(), *y = curl_url();
  if (x && y && !curl_url_set(x, CURLUPART_URL, a, CURLU_GUESS_SCHEME) && !curl_url_set(y, CURLUPART_URL, a, CURLU_GUESS_SCHEME)
      && !curl_url_set(y, CURLUPART_URL, b, CURLU_URLENCODE)) {
    same = 1;
    CURLUPart parts[] = { CURLUPART_SCHEME, CURLUPART_HOST, CURLUPART_PORT };
    for (int i = 0; i < 3; i++) {
      char *s = NULL, *t = NULL;
      curl_url_get(x, parts[i], &s, CURLU_DEFAULT_PORT); curl_url_get(y, parts[i], &t, CURLU_DEFAULT_PORT);
      if (!s || !t || strcasecmp(s, t)) same = 0;
      curl_free(s); curl_free(t);
    }
  }
  curl_url_cleanup(x); curl_url_cleanup(y);
  return same;
}

static size_t on_head(char *p, size_t s, size_t n, void *u) {
  job *j = u;
  size_t len = s * n;
  if (len > 9 && !memcmp(p, "HTTP/", 5)) {
    // A new hop: a redirect, a 401 before the answer to it, a 100. Only the last one is kept.
    j->hdr.n = 0;
    j->coding = PLAIN;
    const char *sp = memchr(p, ' ', len);
    atomic_store(&j->status, sp ? atoi(sp + 1) : 0);
  }
  char *v;
  if ((v = value_of(p, len, "content-encoding"))) {
    j->coding = !strcasecmp(v, "gzip") || !strcasecmp(v, "x-gzip") || !strcasecmp(v, "deflate") ? INFLATE : !strcasecmp(v, "br") ? BROTLI : PLAIN;
    free(v);
  } else if ((v = value_of(p, len, "set-cookie"))) {
    j->set_cookie = 1;
    free(v);
  } else if (atomic_load(&j->status) / 100 == 3 && (v = value_of(p, len, "location"))) {
    // libcurl itself holds back only Authorization and Cookie.
    char *here = NULL;
    curl_easy_getinfo(j->c, CURLINFO_EFFECTIVE_URL, &here);
    if (!here || !same_origin(here, v)) curl_easy_setopt(j->c, CURLOPT_HTTPHEADER, j->elsewhere);
    // "See other" is a GET. libcurl sees to it only when there was a body.
    if (atomic_load(&j->status) == 303) curl_easy_setopt(j->c, CURLOPT_CUSTOMREQUEST, NULL);
    free(v);
  }
  if (len <= 2) j->dirty = 1;
  return buf_add(&j->hdr, p, len) ? len : 0;
}

static int on_debug(CURL *c, curl_infotype t, char *p, size_t n, void *u) {
  (void)c;
  job *j = u;
  if (t == CURLINFO_HEADER_OUT) { j->sent.n = 0; buf_add(&j->sent, p, n); }
  return 0;
}

uint64_t sd_new(void) {
  pthread_once(&once, init);
  job *j = calloc(1, sizeof *j);
  if (!j) return 0;
  j->c = curl_easy_init();
  j->m = curl_multi_init();
  if (!j->c || !j->m) { curl_easy_cleanup(j->c); curl_multi_cleanup(j->m); free(j); return 0; }
  pthread_mutex_init(&j->mu, NULL);
  pthread_cond_init(&j->ended, NULL);
  atomic_store(&j->refs, 1);
  j->fd = -1;
  j->cap = 256ll << 20;
  CURL *c = j->c;
  curl_easy_setopt(c, CURLOPT_NOSIGNAL, 1L);
  curl_easy_setopt(c, CURLOPT_QUICK_EXIT, 1L); // a cancel does not wait for a slow name lookup
  curl_easy_setopt(c, CURLOPT_PROTOCOLS_STR, "http,https");
  curl_easy_setopt(c, CURLOPT_REDIR_PROTOCOLS_STR, "http,https");
  curl_easy_setopt(c, CURLOPT_ERRORBUFFER, j->err);
  curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, on_body);
  curl_easy_setopt(c, CURLOPT_WRITEDATA, j);
  curl_easy_setopt(c, CURLOPT_HEADERFUNCTION, on_head);
  curl_easy_setopt(c, CURLOPT_HEADERDATA, j);
  curl_easy_setopt(c, CURLOPT_DEBUGFUNCTION, on_debug);
  curl_easy_setopt(c, CURLOPT_DEBUGDATA, j);
  curl_easy_setopt(c, CURLOPT_VERBOSE, 1L);
  curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT_MS, 15000L);
  curl_easy_setopt(c, CURLOPT_HTTP_VERSION, (long)CURL_HTTP_VERSION_2TLS);
  curl_easy_setopt(c, CURLOPT_BUFFERSIZE, 262144L);
  curl_easy_setopt(c, CURLOPT_TCP_KEEPALIVE, 1L);
  curl_easy_setopt(c, CURLOPT_MIME_OPTIONS, (long)CURLMIMEOPT_FORMESCAPE);
  return (uint64_t)(uintptr_t)j;
}

static void drop(job *j) {
  if (atomic_fetch_sub(&j->refs, 1) != 1) return;
  curl_easy_cleanup(j->c);
  curl_multi_cleanup(j->m);
  curl_slist_free_all(j->head);
  curl_slist_free_all(j->elsewhere);
  curl_mime_free(j->mime);
  if (j->upload) fclose(j->upload);
  if (j->fd >= 0) close(j->fd);
  free(j->method); free(j->jar); tape_free(&j->body); free(j->hdr.p); free(j->sent.p); free(j->addr.p); free(j->url.p);
  pthread_cond_destroy(&j->ended);
  pthread_mutex_destroy(&j->mu);
  free(j);
}

void sd_cancel(uint64_t h) {
  if (!h) return;
  atomic_store(&J(h)->cancel, 1);
  curl_multi_wakeup(J(h)->m);
}

void sd_free(uint64_t h) { if (h) { sd_cancel(h); drop(J(h)); } }

static void unreadable(job *j, const char *path, int why) {
  snprintf(j->setup, sizeof j->setup, "Cannot read the file %.160s: %s.", path, strerror(why));
}

static void body_file(job *j, const char *path) {
  struct stat st;
  if (j->upload) fclose(j->upload);
  j->upload = fopen(path, "rb");
  if (!j->upload || fstat(fileno(j->upload), &st)) { unreadable(j, path, errno); return; }
  if (!S_ISREG(st.st_mode)) { unreadable(j, path, S_ISDIR(st.st_mode) ? EISDIR : EINVAL); return; }
  curl_easy_setopt(j->c, CURLOPT_POST, 1L);
  curl_easy_setopt(j->c, CURLOPT_POSTFIELDS, NULL);
  curl_easy_setopt(j->c, CURLOPT_READDATA, j->upload);
  curl_easy_setopt(j->c, CURLOPT_POSTFIELDSIZE_LARGE, (curl_off_t)st.st_size);
}

static void client_file(job *j, CURLoption path, CURLoption type, const char *s) {
  size_t n = strlen(s);
  if (access(s, R_OK)) { unreadable(j, s, errno); return; }
  curl_easy_setopt(j->c, path, s);
  if (n > 4 && (!strcasecmp(s + n - 4, ".p12") || !strcasecmp(s + n - 4, ".pfx"))) curl_easy_setopt(j->c, type, "P12");
}

void sd_text(uint64_t h, uint32_t key, const uint8_t *p, size_t n) {
  job *j = J(h);
  CURL *c = j->c;
  if (key == SD_BODY) {
    curl_easy_setopt(c, CURLOPT_POSTFIELDSIZE_LARGE, (curl_off_t)n);
    if (curl_easy_setopt(c, CURLOPT_COPYPOSTFIELDS, n ? (const char *)p : ""))
      strlcpy(j->setup, "There is not enough memory to send this body.", sizeof j->setup);
    return;
  }
  char *s = cstr(p, n);
  if (!s) return;
  switch (key) {
    case SD_URL: curl_easy_setopt(c, CURLOPT_URL, s); break;
    case SD_METHOD: free(j->method); j->method = s; return;
    case SD_BODY_FILE: body_file(j, s); break;
    case SD_USER: curl_easy_setopt(c, CURLOPT_USERNAME, s); break;
    case SD_PASS: curl_easy_setopt(c, CURLOPT_PASSWORD, s); break;
    case SD_PROXY:
      curl_easy_setopt(c, CURLOPT_PROXY, s);
      curl_easy_setopt(c, CURLOPT_NOPROXY, ""); // a proxy asked for is used for every host, whatever NO_PROXY says
      break;
    case SD_COOKIE_FILE: curl_easy_setopt(c, CURLOPT_COOKIEFILE, s); free(j->jar); j->jar = s; return;
    case SD_CERT: client_file(j, CURLOPT_SSLCERT, CURLOPT_SSLCERTTYPE, s); break;
    case SD_KEY: client_file(j, CURLOPT_SSLKEY, CURLOPT_SSLKEYTYPE, s); break;
    case SD_SIGV4: curl_easy_setopt(c, CURLOPT_AWS_SIGV4, s); j->signs = 1; break;
  }
  free(s);
}

void sd_num(uint64_t h, uint32_t key, int64_t v) {
  job *j = J(h);
  CURL *c = j->c;
  switch (key) {
    case SD_TIMEOUT_MS:
      curl_easy_setopt(c, CURLOPT_TIMEOUT_MS, (long)v);
      if (v > 0 && v < 15000) curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT_MS, (long)v);
      break;
    case SD_FOLLOW:
      // OBEYCODE: a 303 after a PUT is a GET, whatever the verb was called.
      curl_easy_setopt(c, CURLOPT_FOLLOWLOCATION, v > 0 ? (long)CURLFOLLOW_OBEYCODE : 0L);
      curl_easy_setopt(c, CURLOPT_MAXREDIRS, (long)v);
      break;
    case SD_VERIFY: curl_easy_setopt(c, CURLOPT_SSL_VERIFYPEER, (long)(v != 0)); curl_easy_setopt(c, CURLOPT_SSL_VERIFYHOST, v ? 2L : 0L); break;
    case SD_AUTH: curl_easy_setopt(c, CURLOPT_HTTPAUTH, v == 2 ? (long)CURLAUTH_DIGEST : v == 3 ? (long)CURLAUTH_NTLM : (long)CURLAUTH_BASIC); break;
    case SD_CAP: j->cap = v; break;
  }
}

static void push(struct curl_slist **to, const char *s) {
  struct curl_slist *l = curl_slist_append(*to, s);
  if (l) *to = l;
}

void sd_header(uint64_t h, const uint8_t *p, size_t n, uint32_t bound) {
  char *s = cstr(p, n);
  if (!s) return;
  push(&J(h)->head, s);
  if (!bound) push(&J(h)->elsewhere, s);
  free(s);
}

void sd_part(uint64_t h, const uint8_t *name, size_t nn, const uint8_t *val, size_t vn, const uint8_t *mime, size_t mn, uint32_t is_file) {
  job *j = J(h);
  if (!j->mime) j->mime = curl_mime_init(j->c);
  curl_mimepart *m = curl_mime_addpart(j->mime);
  char *k = cstr(name, nn), *v = cstr(val, vn), *t = cstr(mime, mn);
  if (m && k && v && t) {
    curl_mime_name(m, k);
    if (is_file) {
      struct stat st;
      if (stat(v, &st) || access(v, R_OK)) unreadable(j, v, errno);
      else if (!S_ISREG(st.st_mode)) unreadable(j, v, S_ISDIR(st.st_mode) ? EISDIR : EINVAL);
      else curl_mime_filedata(m, v);
    } else curl_mime_data(m, v, vn);
    if (mn) curl_mime_type(m, t);
  }
  free(k); free(v); free(t);
}

static int64_t off(CURL *c, CURLINFO i) { curl_off_t v = 0; curl_easy_getinfo(c, i, &v); return v; }
static int64_t lng(CURL *c, CURLINFO i) { long v = 0; curl_easy_getinfo(c, i, &v); return v; }

// libcurl signs a text body itself. A streamed file needs its hash in this header.
static void sign_file(job *j) {
  uint8_t b[65536], d[CC_SHA256_DIGEST_LENGTH];
  char line[32 + 2 * sizeof d] = "x-amz-content-sha256: ";
  CC_SHA256_CTX x;
  CC_SHA256_Init(&x);
  for (size_t n; (n = fread(b, 1, sizeof b, j->upload)) > 0;) CC_SHA256_Update(&x, b, (CC_LONG)n);
  CC_SHA256_Final(d, &x);
  rewind(j->upload);
  for (size_t i = 0, at = strlen(line); i < sizeof d; i++, at += 2) snprintf(line + at, 3, "%02x", d[i]);
  push(&j->head, line);
}

static struct curl_slist *cookies(CURL *c) { struct curl_slist *l = NULL; curl_easy_getinfo(c, CURLINFO_COOKIELIST, &l); return l; }

// libcurl's lines: domain, tail, path, secure, expires, name, value. The first, third and sixth name the cookie.
static int same_cookie(const char *a, const char *b) {
  for (int f = 0; f < 6; f++) {
    size_t x = strcspn(a, "\t"), y = strcspn(b, "\t");
    if ((f == 0 || f == 2 || f == 5) && (x != y || memcmp(a, b, x))) return 0;
    if (!a[x] || !b[y]) return 0;
    a += x + 1; b += y + 1;
  }
  return 1;
}

static char *expired(const char *line) {
  const char *p = line;
  for (int f = 0; f < 4; f++) { p = strchr(p, '\t'); if (!p) return NULL; p++; }
  const char *rest = strchr(p, '\t');
  char *s = rest ? malloc(strlen(line) + 2) : NULL;
  if (s) sprintf(s, "%.*s1%s", (int)(p - line), line, rest);
  return s;
}

// Only what this run changed goes into the jar, so runs side by side keep each other's cookies.
static void save_cookies(job *j, struct curl_slist *before) {
  char lock[1100];
  snprintf(lock, sizeof lock, "%s.lock", j->jar);
  int l = open(lock, O_CREAT | O_RDWR | O_CLOEXEC, 0600);
  if (l >= 0) flock(l, LOCK_EX);
  int made = open(j->jar, O_CREAT | O_WRONLY | O_CLOEXEC, 0600); // libcurl keeps the mode it finds
  if (made >= 0) close(made);
  CURL *c = curl_easy_init();
  struct curl_slist *after = cookies(j->c);
  if (c) {
    curl_easy_setopt(c, CURLOPT_COOKIEFILE, j->jar);
    curl_easy_setopt(c, CURLOPT_COOKIELIST, "RELOAD");
    for (struct curl_slist *a = after; a; a = a->next) {
      struct curl_slist *b = before;
      while (b && strcmp(a->data, b->data)) b = b->next;
      if (!b) curl_easy_setopt(c, CURLOPT_COOKIELIST, a->data);
    }
    for (struct curl_slist *b = before; b; b = b->next) {
      struct curl_slist *a = after;
      while (a && !same_cookie(a->data, b->data)) a = a->next;
      char *gone = a ? NULL : expired(b->data);
      if (gone) curl_easy_setopt(c, CURLOPT_COOKIELIST, gone);
      free(gone);
    }
    curl_easy_setopt(c, CURLOPT_COOKIEJAR, j->jar);
    curl_easy_cleanup(c);
  }
  curl_slist_free_all(after);
  if (l >= 0) close(l);
}

static int transfer(job *j) {
  int running = 1, left, code = CURLE_ABORTED_BY_CALLBACK;
  if (curl_multi_add_handle(j->m, j->c)) return CURLE_OUT_OF_MEMORY;
  while (running && !atomic_load(&j->cancel)) {
    if (curl_multi_perform(j->m, &running)) { code = CURLE_OUT_OF_MEMORY; break; }
    int sleep = tell(j);
    if (running) curl_multi_poll(j->m, NULL, 0, sleep, NULL);
  }
  for (CURLMsg *m; (m = curl_multi_info_read(j->m, &left));) if (m->msg == CURLMSG_DONE) code = m->data.result;
  curl_multi_remove_handle(j->m, j->c);
  return code;
}

static void finish(job *j, int code) {
  pthread_mutex_lock(&j->mu);
  j->code = code;
  atomic_store(&j->done, 1);
  pthread_cond_broadcast(&j->ended);
  pthread_mutex_unlock(&j->mu);
}

static int work(job *j) {
  CURL *c = j->c;
  if (j->setup[0]) { strlcpy(j->err, j->setup, sizeof j->err); finish(j, CURLE_READ_ERROR); return CURLE_READ_ERROR; }
  if (j->signs && j->upload) sign_file(j);
  curl_easy_setopt(c, CURLOPT_HTTPHEADER, j->head);
  if (j->mime) curl_easy_setopt(c, CURLOPT_MIMEPOST, j->mime);
  if (j->method && !strcmp(j->method, "HEAD")) curl_easy_setopt(c, CURLOPT_NOBODY, 1L);
  else if (j->method) curl_easy_setopt(c, CURLOPT_CUSTOMREQUEST, j->method);
  // Only a POST becomes a GET after a 301 or 302. To libcurl every verb with a body is a POST.
  if (j->method && strcmp(j->method, "POST")) curl_easy_setopt(c, CURLOPT_POSTREDIR, (long)(CURL_REDIR_POST_301 | CURL_REDIR_POST_302));
  struct curl_slist *before = NULL;
  if (j->jar) { curl_easy_setopt(c, CURLOPT_COOKIELIST, "RELOAD"); before = cookies(c); }

  int64_t t0 = now_us();
  int code = transfer(j);
  char *s = NULL;
  j->dns = off(c, CURLINFO_NAMELOOKUP_TIME_T);
  j->tcp = off(c, CURLINFO_CONNECT_TIME_T);
  j->tls = off(c, CURLINFO_APPCONNECT_TIME_T);
  j->out = off(c, CURLINFO_POSTTRANSFER_TIME_T);
  if (!j->out) j->out = off(c, CURLINFO_PRETRANSFER_TIME_T);
  j->first = off(c, CURLINFO_STARTTRANSFER_TIME_T);
  j->total = code == CURLE_ABORTED_BY_CALLBACK ? now_us() - t0 : off(c, CURLINFO_TOTAL_TIME_T);
  j->wire = off(c, CURLINFO_SIZE_DOWNLOAD_T);
  j->version = lng(c, CURLINFO_HTTP_VERSION);
  j->oserr = lng(c, CURLINFO_OS_ERRNO);
  if (!curl_easy_getinfo(c, CURLINFO_PRIMARY_IP, &s) && s) buf_add(&j->addr, s, strlen(s));
  if (!curl_easy_getinfo(c, CURLINFO_EFFECTIVE_URL, &s) && s) buf_add(&j->url, s, strlen(s));
  if (j->jar && j->set_cookie) save_cookies(j, before);
  curl_slist_free_all(before);

  if (!code && j->unpacking && !j->whole) {
    strlcpy(j->setup, "The packed body ended too early.", sizeof j->setup);
    code = CURLE_BAD_CONTENT_ENCODING;
  }
  if (j->coding == INFLATE && j->unpacking) inflateEnd(&j->z);
  if (j->coding == BROTLI && j->unpacking) compression_stream_destroy(&j->br);
  if (atomic_load(&j->truncated)) code = CURLE_OK;
  else if (code && j->setup[0]) { strlcpy(j->err, j->setup, sizeof j->err); code = CURLE_BAD_CONTENT_ENCODING; }
  else if (code && !j->err[0]) strlcpy(j->err, curl_easy_strerror(code), sizeof j->err);
  finish(j, code);
  return code;
}

int32_t sd_perform(uint64_t h) {
  if (atomic_exchange(&J(h)->started, 1)) return -1;
  return work(J(h));
}

static void *run(void *u) {
  job *j = u;
  pthread_setname_np("doe.wire");
  work(j);
  sd_poke(j->fd);
  drop(j);
  return NULL;
}

int32_t sd_start(uint64_t h, int32_t fd) {
  job *j = J(h);
  if (atomic_exchange(&j->started, 1)) return -1;
  j->fd = own_fd(fd);
  atomic_fetch_add(&j->refs, 1);
  pthread_t t;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  pthread_attr_set_qos_class_np(&a, QOS_CLASS_USER_INITIATED, 0);
  int r = pthread_create(&t, &a, run, j);
  pthread_attr_destroy(&a);
  if (r) {
    snprintf(j->err, sizeof j->err, "No thread could be started for this request: %s.", strerror(r));
    finish(j, CURLE_FAILED_INIT);
    sd_poke(j->fd);
    drop(j);
  }
  return r;
}

void sd_wait(uint64_t h) {
  job *j = J(h);
  if (!atomic_load(&j->started)) return;
  pthread_mutex_lock(&j->mu);
  while (!atomic_load(&j->done)) pthread_cond_wait(&j->ended, &j->mu);
  pthread_mutex_unlock(&j->mu);
}

int64_t sd_stat(uint64_t h, uint32_t key) {
  job *j = J(h);
  switch (key) {
    case SD_STARTED: return atomic_load(&j->started);
    case SD_DONE: return atomic_load(&j->done);
    case SD_TRUNCATED: return atomic_load(&j->truncated);
    case SD_STATUS: return atomic_load(&j->status);
    case SD_BYTES_BODY: {
      pthread_mutex_lock(&j->mu);
      int64_t n = (int64_t)j->body.n;
      pthread_mutex_unlock(&j->mu);
      return n;
    }
  }
  if (!atomic_load(&j->done)) return 0;
  switch (key) {
    case SD_T_DNS: return j->dns;
    case SD_T_TCP: return j->tcp;
    case SD_T_TLS: return j->tls;
    case SD_T_SENT: return j->out;
    case SD_T_FIRST: return j->first;
    case SD_T_TOTAL: return j->total;
    case SD_BYTES_WIRE: return j->wire;
    case SD_VERSION: return j->version == CURL_HTTP_VERSION_2_0 ? 20 : j->version == CURL_HTTP_VERSION_1_0 ? 10 : j->version == CURL_HTTP_VERSION_3 ? 30 : 11;
    case SD_ERR: return j->code;
    case SD_ERRNO: return j->oserr;
    case SD_LEN_HEAD: return (int64_t)j->hdr.n;
    case SD_LEN_SENT: return (int64_t)j->sent.n;
    case SD_LEN_ERR: return (int64_t)strlen(j->err);
    case SD_LEN_ADDR: return (int64_t)j->addr.n;
    case SD_LEN_URL: return (int64_t)j->url.n;
  }
  return 0;
}

static size_t copy(const buf *b, uint64_t at, uint8_t *out, size_t n) {
  size_t left = at < b->n ? b->n - (size_t)at : 0;
  size_t take = n < left ? n : left;
  if (take) memcpy(out, b->p + at, take);
  return take;
}

size_t sd_read(uint64_t h, uint32_t what, uint64_t at, uint8_t *out, size_t n) {
  job *j = J(h);
  if (what == SD_R_BODY) {
    pthread_mutex_lock(&j->mu);
    size_t r = tape_copy(&j->body, at, out, n, 0);
    pthread_mutex_unlock(&j->mu);
    return r;
  }
  if (!atomic_load(&j->done)) return 0;
  if (what == SD_R_TAKE) return tape_copy(&j->body, at, out, n, 1);
  buf e = { (uint8_t *)j->err, strlen(j->err), 0 };
  return copy(what == SD_R_HEAD ? &j->hdr : what == SD_R_SENT ? &j->sent : what == SD_R_ADDR ? &j->addr : what == SD_R_URL ? &j->url : &e, at, out, n);
}

int32_t sd_keep(const uint8_t *path, size_t pn, const uint8_t *p, size_t n) {
  char *to = cstr(path, pn), tmp[1100];
  if (!to) return ENOMEM;
  int e = 0;
  if (snprintf(tmp, sizeof tmp, "%s.XXXXXX", to) >= (int)sizeof tmp) { free(to); return ENAMETOOLONG; }
  int fd = mkstemp(tmp); // 0600
  if (fd < 0) { e = errno; free(to); return e; }
  for (size_t at = 0; at < n && !e;) {
    ssize_t w = write(fd, p + at, n - at);
    if (w < 0) e = errno; else at += (size_t)w;
  }
  if (close(fd) && !e) e = errno;
  if (!e && rename(tmp, to)) e = errno;
  if (e) unlink(tmp);
  free(to);
  return e;
}

int32_t sd_pipe(int32_t *rd, int32_t *wr) {
  int p[2];
  if (pipe(p)) return -1;
  for (int i = 0; i < 2; i++) { fcntl(p[i], F_SETFL, O_NONBLOCK); fcntl(p[i], F_SETFD, FD_CLOEXEC); }
  fcntl(p[1], F_SETNOSIGPIPE, 1);
  *rd = p[0]; *wr = p[1];
  return 0;
}

static void changed(ConstFSEventStreamRef s, void *u, size_t n, void *paths, const FSEventStreamEventFlags *f, const FSEventStreamEventId *i) {
  (void)s; (void)n; (void)paths; (void)f; (void)i;
  sd_poke((int)(intptr_t)u);
}

// The stream is made, used and ended on this one queue, so a callback never meets a closed descriptor.
static dispatch_queue_t watch_q;
static FSEventStreamRef watching;
static int watch_fd = -1;
static pthread_once_t watch_once = PTHREAD_ONCE_INIT;
static void watch_init(void) { watch_q = dispatch_queue_create("doe.watch", DISPATCH_QUEUE_SERIAL); }

static int rewatch(CFArrayRef folders, int fd) {
  if (watching) { FSEventStreamStop(watching); FSEventStreamInvalidate(watching); FSEventStreamRelease(watching); watching = NULL; }
  if (watch_fd >= 0) { close(watch_fd); watch_fd = -1; }
  if (!CFArrayGetCount(folders)) return 0;
  watch_fd = own_fd(fd);
  if (watch_fd < 0) return -1;
  FSEventStreamContext x = { 0, (void *)(intptr_t)watch_fd, NULL, NULL, NULL };
  watching = FSEventStreamCreate(NULL, changed, &x, folders, kFSEventStreamEventIdSinceNow, 0.04, kFSEventStreamCreateFlagNoDefer | kFSEventStreamCreateFlagFileEvents);
  if (!watching) return -1;
  FSEventStreamSetDispatchQueue(watching, watch_q);
  return FSEventStreamStart(watching) ? 0 : -1;
}

int32_t sd_watch(const uint8_t *paths, size_t n, int32_t fd) {
  pthread_once(&watch_once, watch_init);
  CFMutableArrayRef a = CFArrayCreateMutable(NULL, 0, &kCFTypeArrayCallBacks);
  for (size_t i = 0, from = 0; i <= n; i++)
    if (i == n || !paths[i]) {
      if (i > from) {
        CFStringRef s = CFStringCreateWithBytes(NULL, paths + from, (CFIndex)(i - from), kCFStringEncodingUTF8, false);
        if (s) { CFArrayAppendValue(a, s); CFRelease(s); }
      }
      from = i + 1;
    }
  __block int r;
  dispatch_sync(watch_q, ^{ r = rewatch(a, fd); });
  CFRelease(a);
  return r;
}
