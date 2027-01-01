#include "sys.h"
#include "wire.h"
#include <ctype.h>
#include <curl/curl.h>
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
#include <zlib.h>

#if LIBCURL_VERSION_NUM < 0x075700
#error "Doe needs libcurl 7.87 or newer."
#endif
#if LIBCURL_VERSION_NUM < 0x080d00
#define CURLFOLLOW_OBEYCODE 1L
#endif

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
#ifdef _WIN32
  if (!win_commit(t->p, t->n, t->n + n)) return 0;
#endif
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

typedef struct talk talk;

typedef struct {
  CURL *c;
  CURLM *m, *shared;
  struct curl_slist *head, *elsewhere, *had;
  curl_mime *mime;
  pthread_mutex_t mu;
  pthread_cond_t ended;
  tape body;
  buf hdr, sent, addr, url;
  char err[CURL_ERROR_SIZE], setup[CURL_ERROR_SIZE];
  int64_t cap, wire, dns, tcp, tls, out, first, total, version, oserr, limit_ms;
  atomic_int refs, started, cancel, done, truncated, status;
  int code;
  int fd, dirty, signs, set_cookie, stay;
  int64_t last_poke, t0;
  uint32_t user;
  FILE *upload;
  char *method, *jar, *login, *password;
  talk *talk;
  int coding, unpacking, whole;
  z_stream z;
  void *br;
} job;

#define J(h) ((job *)(uintptr_t)(h))
static pthread_once_t once = PTHREAD_ONCE_INIT;
static void init(void) { curl_global_init(CURL_GLOBAL_DEFAULT); }

static char *cstr(const uint8_t *p, size_t n) {
  char *s = malloc(n + 1);
  if (s) { if (n) memcpy(s, p, n); s[n] = 0; }
  return s;
}

static void say(char to[CURL_ERROR_SIZE], const char *s) { snprintf(to, CURL_ERROR_SIZE, "%s", s); }

void sd_poke(int32_t fd) { if (fd >= 0) sys_poke(fd); }
int64_t sd_drain(int32_t fd) {
  char b[256];
  int64_t all = 0;
  for (ssize_t n; (n = read(fd, b, sizeof b)) > 0;) all += n;
  return all;
}
int32_t sd_isatty(int32_t fd) { return isatty(fd); }

static int to_wait(job *j) {
  if (!j->dirty || j->fd < 0) return 1000;
  int64_t now = sys_now_us() / 1000, left = j->last_poke + POKE_EVERY_MS - now;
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
  if (!ok) { say(j->setup, "There is not enough memory for this body."); return 0; }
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
  size_t room;
  if (!j->br && !(j->br = sys_br_new())) return garbled(j, "br");
  j->unpacking = 1;
  do {
    if (j->whole) return 1;
    room = sizeof out;
    int r = sys_br(j->br, &p, &n, out, &room);
    if (r == BR_BAD) return garbled(j, "br");
    if (r == BR_END) j->whole = 1;
    if (!keep(j, out, sizeof out - room)) return 0;
  } while (n || room == 0);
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

// Where a Location leads, when that is another computer.
static char *far_host(const char *here, const char *to) {
  char *host = NULL, *away = NULL;
  CURLU *u = curl_url();
  if (u && !curl_url_set(u, CURLUPART_URL, here, CURLU_GUESS_SCHEME) && !curl_url_set(u, CURLUPART_URL, to, CURLU_URLENCODE)
      && !curl_url_get(u, CURLUPART_HOST, &host, 0)) {
    size_t n = strlen(host), tail = strlen(".localhost");
    int local = !strcasecmp(host, "localhost") || (n > tail && !strcasecmp(host + n - tail, ".localhost"))
      || !strcmp(host, "[::1]") || !strcmp(host, "0.0.0.0") || (!strncmp(host, "127.", 4) && strspn(host, "0123456789.") == n);
    if (!local) away = strdup(host);
  }
  curl_free(host);
  curl_url_cleanup(u);
  return away;
}

static char *host_read(const char *url) {
  char *host = NULL;
  CURLU *u = curl_url();
  if (u && !curl_url_set(u, CURLUPART_URL, url, CURLU_GUESS_SCHEME | CURLU_NON_SUPPORT_SCHEME)) curl_url_get(u, CURLUPART_HOST, &host, 0);
  curl_url_cleanup(u);
  return host;
}

// Whether libcurl finds this host in an address. It reads both, so that 127.1 is 127.0.0.1 on either side.
// What it cannot read at all passes, for it will not send that either.
int32_t sd_leads_to(const uint8_t *url, size_t n, const uint8_t *host, size_t hn) {
  char *full = cstr(url, n), *name = cstr(host, hn), *plain = malloc(hn + 12);
  if (!full || !name || !plain) { free(full); free(name); free(plain); return 0; }
  snprintf(plain, hn + 12, strchr(name, ':') ? "http://[%s]/" : "http://%s/", name);
  char *to = host_read(full), *said = *name ? host_read(plain) : NULL;
  int32_t same = !to || !*to || (said && !strcasecmp(to, said));
  curl_free(to); curl_free(said);
  free(full); free(name); free(plain);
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
    char *away = j->stay && here ? far_host(here, v) : NULL;
    if (away) {
      snprintf(j->setup, sizeof j->setup, "It was sent on to %.200s, which this load test may not reach.", away);
      free(away); free(v);
      return 0;
    }
    if (!here || !same_origin(here, v)) curl_easy_setopt(j->c, CURLOPT_HTTPHEADER, j->elsewhere);
    // "See other" is a GET. libcurl sees to it only when there was a body. Before 8.13 it does not
    // see to a POST after a 301 or 302 either.
    int code = atomic_load(&j->status), post = j->method && !strcmp(j->method, "POST");
    if (code == 303 || (post && (code == 301 || code == 302))) curl_easy_setopt(j->c, CURLOPT_CUSTOMREQUEST, NULL);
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
  if (!j->c) { free(j); return 0; }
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
  curl_easy_setopt(c, CURLOPT_PRIVATE, j);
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
#ifdef _WIN32 // otherwise a certificate of an own authority, which lists no place to ask about it, is refused
  curl_easy_setopt(c, CURLOPT_SSL_OPTIONS, (long)CURLSSLOPT_REVOKE_BEST_EFFORT);
#endif
  return (uint64_t)(uintptr_t)j;
}

static void talk_free(talk *t);

static void drop(job *j) {
  if (atomic_fetch_sub(&j->refs, 1) != 1) return;
  if (j->shared) curl_multi_remove_handle(j->shared, j->c);
  curl_easy_cleanup(j->c);
  curl_multi_cleanup(j->m);
  curl_slist_free_all(j->head);
  curl_slist_free_all(j->elsewhere);
  curl_mime_free(j->mime);
  if (j->upload) fclose(j->upload);
  if (j->fd >= 0) close(j->fd);
  talk_free(j->talk);
  free(j->method); free(j->jar); free(j->login); free(j->password); tape_free(&j->body); free(j->hdr.p); free(j->sent.p); free(j->addr.p); free(j->url.p);
  pthread_cond_destroy(&j->ended);
  pthread_mutex_destroy(&j->mu);
  free(j);
}

void sd_cancel(uint64_t h) {
  if (!h) return;
  atomic_store(&J(h)->cancel, 1);
  if (J(h)->m) curl_multi_wakeup(J(h)->m);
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

static int add_file(buf *b, const char *path) {
  char part[16384];
  FILE *f = fopen(path, "rb");
  if (!f) return errno;
  errno = 0;
  for (size_t n; (n = fread(part, 1, sizeof part, f)) > 0;) buf_add(b, part, n);
  int e = ferror(f) ? (errno ? errno : EIO) : 0;
  fclose(f);
  return e;
}

// libcurl takes one list of authorities in place of its own, so the usual ones are put behind these.
static void trust(job *j, const char *path) {
  buf b = { 0 };
  const char *usual = curl_version_info(CURLVERSION_NOW)->cainfo;
  int e = add_file(&b, path);
  if (e) unreadable(j, path, e);
  else if (!buf_add(&b, "\n", 2) || !strstr((char *)b.p, "-----BEGIN "))
    snprintf(j->setup, sizeof j->setup, "The file %.140s has no certificate in PEM form, which begins with -----BEGIN CERTIFICATE-----.", path);
  else {
    b.n--;
    if (usual) add_file(&b, usual);
    struct curl_blob all = { b.p, b.n, CURL_BLOB_COPY };
    curl_easy_setopt(j->c, CURLOPT_CAINFO_BLOB, &all);
    curl_easy_setopt(j->c, CURLOPT_PROXY_CAINFO_BLOB, &all);
  }
  free(b.p);
}

void sd_text(uint64_t h, uint32_t key, const uint8_t *p, size_t n) {
  job *j = J(h);
  CURL *c = j->c;
  if (key == SD_BODY) {
    curl_easy_setopt(c, CURLOPT_POSTFIELDSIZE_LARGE, (curl_off_t)n);
    if (curl_easy_setopt(c, CURLOPT_COPYPOSTFIELDS, n ? (const char *)p : ""))
      say(j->setup, "There is not enough memory to send this body.");
    return;
  }
  char *s = cstr(p, n);
  if (!s) return;
  switch (key) {
    case SD_URL: curl_easy_setopt(c, CURLOPT_URL, s); break;
    case SD_METHOD: free(j->method); j->method = s; return;
    case SD_BODY_FILE: body_file(j, s); break;
    case SD_USER: curl_easy_setopt(c, CURLOPT_USERNAME, s); free(j->login); j->login = s; return;
    case SD_PASS: curl_easy_setopt(c, CURLOPT_PASSWORD, s); free(j->password); j->password = s; return;
    case SD_PROXY:
      curl_easy_setopt(c, CURLOPT_PROXY, s);
      curl_easy_setopt(c, CURLOPT_NOPROXY, ""); // a proxy asked for is used for every host, whatever NO_PROXY says
      break;
    case SD_COOKIE_FILE: curl_easy_setopt(c, CURLOPT_COOKIEFILE, s); free(j->jar); j->jar = s; return;
    case SD_CERT: client_file(j, CURLOPT_SSLCERT, CURLOPT_SSLCERTTYPE, s); break;
    case SD_KEY: client_file(j, CURLOPT_SSLKEY, CURLOPT_SSLKEYTYPE, s); break;
    case SD_CA: trust(j, s); break;
    case SD_SIGV4: curl_easy_setopt(c, CURLOPT_AWS_SIGV4, s); j->signs = 1; break;
  }
  free(s);
}

void sd_num(uint64_t h, uint32_t key, int64_t v) {
  job *j = J(h);
  CURL *c = j->c;
  switch (key) {
    case SD_TIMEOUT_MS:
      j->limit_ms = v;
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
    case SD_NEAR: j->stay = v != 0; break;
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
  uint8_t d[32];
  char line[32 + 2 * sizeof d] = "x-amz-content-sha256: ";
  if (sys_sha256(j->upload, d)) { say(j->setup, "The file to send could not be read to its end, so it was not signed."); return; }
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

static void merge_cookies_into_jar(job *j, struct curl_slist *before) {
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

static int drive(job *j) {
  int running = 1, left, code = CURLE_ABORTED_BY_CALLBACK;
  while (running && !atomic_load(&j->cancel)) {
    if (curl_multi_perform(j->m, &running)) { code = CURLE_OUT_OF_MEMORY; break; }
    int sleep = to_wait(j);
    if (running) curl_multi_poll(j->m, NULL, 0, sleep, NULL);
  }
  for (CURLMsg *m; (m = curl_multi_info_read(j->m, &left));) if (m->msg == CURLMSG_DONE) code = m->data.result;
  return code;
}

static int transfer(job *j) {
  if (curl_multi_add_handle(j->m, j->c)) return CURLE_OUT_OF_MEMORY;
  int code = drive(j);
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

static int begin(job *j) {
  CURL *c = j->c;
  if (!j->setup[0] && j->signs && j->upload) sign_file(j);
  if (j->setup[0]) { say(j->err, j->setup); finish(j, CURLE_READ_ERROR); return CURLE_READ_ERROR; }
  curl_easy_setopt(c, CURLOPT_HTTPHEADER, j->head);
  if (j->mime) curl_easy_setopt(c, CURLOPT_MIMEPOST, j->mime);
  if (j->method && !strcmp(j->method, "HEAD")) curl_easy_setopt(c, CURLOPT_NOBODY, 1L);
  else if (j->method) curl_easy_setopt(c, CURLOPT_CUSTOMREQUEST, j->method);
  // Only a POST becomes a GET after a 301 or 302. To libcurl every verb with a body is a POST.
  if (j->method && strcmp(j->method, "POST")) curl_easy_setopt(c, CURLOPT_POSTREDIR, (long)(CURL_REDIR_POST_301 | CURL_REDIR_POST_302));
  if (j->jar) { curl_easy_setopt(c, CURLOPT_COOKIELIST, "RELOAD"); j->had = cookies(c); }
  j->t0 = sys_now_us();
  return 0;
}

#include "talk.c"

static int end(job *j, int code) {
  CURL *c = j->c;
  char *s = NULL;
  j->dns = off(c, CURLINFO_NAMELOOKUP_TIME_T);
  j->tcp = off(c, CURLINFO_CONNECT_TIME_T);
  j->tls = off(c, CURLINFO_APPCONNECT_TIME_T);
#if LIBCURL_VERSION_NUM >= 0x080a00
  j->out = off(c, CURLINFO_POSTTRANSFER_TIME_T);
#endif
  if (!j->out) j->out = off(c, CURLINFO_PRETRANSFER_TIME_T);
  j->first = off(c, CURLINFO_STARTTRANSFER_TIME_T);
  j->total = code == CURLE_ABORTED_BY_CALLBACK ? sys_now_us() - j->t0 : off(c, CURLINFO_TOTAL_TIME_T);
  if (j->talk) {
    j->total = sys_now_us() - j->t0;
    if (j->talk->kind == WS) { j->out = j->talk->sent; j->first = j->talk->head; }
  }
  j->wire = off(c, CURLINFO_SIZE_DOWNLOAD_T);
  j->version = lng(c, CURLINFO_HTTP_VERSION);
  j->oserr = lng(c, CURLINFO_OS_ERRNO);
  if (!curl_easy_getinfo(c, CURLINFO_PRIMARY_IP, &s) && s) buf_add(&j->addr, s, strlen(s));
  if (!curl_easy_getinfo(c, CURLINFO_EFFECTIVE_URL, &s) && s) buf_add(&j->url, s, strlen(s));
  if (j->jar && j->set_cookie) merge_cookies_into_jar(j, j->had);
  curl_slist_free_all(j->had);
  j->had = NULL;

  if (!code && j->unpacking && !j->whole) {
    say(j->setup, "The packed body ended too early.");
    code = CURLE_BAD_CONTENT_ENCODING;
  }
  if (j->coding == INFLATE && j->unpacking) inflateEnd(&j->z);
  if (j->br) sys_br_free(j->br);
  if (atomic_load(&j->truncated) && !j->talk) code = CURLE_OK;
  else if (code && (j->setup[0] || code >= SD_E_REFUSED)) { say(j->err, j->setup); if (!j->talk) code = CURLE_BAD_CONTENT_ENCODING; }
  else if (code && !j->err[0]) say(j->err, curl_easy_strerror(code));
  finish(j, code);
  return code;
}

static int work(job *j) {
  if (!j->m && !(j->m = curl_multi_init())) { say(j->setup, "Too many files are open to send this request."); }
  int code = begin(j);
  return code ? code : end(j, j->talk ? converse(j) : transfer(j));
}

int32_t sd_perform(uint64_t h) {
  if (atomic_exchange(&J(h)->started, 1)) return -1;
  return work(J(h));
}

static void *run(void *u) {
  job *j = u;
  sys_thread_begin();
  work(j);
  sd_poke(j->fd);
  drop(j);
  return NULL;
}

int32_t sd_start(uint64_t h, int32_t fd) {
  job *j = J(h);
  if (atomic_exchange(&j->started, 1)) return -1;
  j->fd = sys_own_fd(fd);
  j->m = curl_multi_init();
  atomic_fetch_add(&j->refs, 1);
  pthread_t t;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  sys_thread_attr(&a);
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

typedef struct {
  CURLM *m;
  CURLSH **own;
  uint32_t users, first, waiting, *ended;
} crowd;

#define G(h) ((crowd *)(uintptr_t)(h))
static atomic_int asked_to_stop;
static void on_stop(int s) { (void)s; atomic_store(&asked_to_stop, 1); }

int32_t sd_stop_asked(int32_t listen) {
  if (listen) {
    struct sigaction a = { .sa_handler = on_stop, .sa_flags = SA_RESETHAND };
    int all[] = { SIGINT, SIGTERM, SIGHUP };
    for (int i = 0; i < 3; i++) sigaction(all[i], &a, NULL);
  }
  return atomic_load(&asked_to_stop);
}

void sd_crowd_free(uint64_t h) {
  crowd *g = G(h);
  if (!g) return;
  for (uint32_t i = 0; g->own && i < g->users; i++) if (g->own[i]) curl_share_cleanup(g->own[i]);
  curl_multi_cleanup(g->m);
  free(g->own); free(g->ended); free(g);
}

// 0 when this many connections cannot be open at once.
uint64_t sd_crowd_new(uint32_t users) {
  pthread_once(&once, init);
  struct rlimit l;
  rlim_t want = (rlim_t)users + 128;
  if (!getrlimit(RLIMIT_NOFILE, &l) && l.rlim_cur < want) {
    l.rlim_cur = want;
    if ((l.rlim_max != RLIM_INFINITY && want > l.rlim_max) || setrlimit(RLIMIT_NOFILE, &l)) return 0;
  }
  crowd *g = calloc(1, sizeof *g);
  if (!g) return 0;
  g->m = curl_multi_init();
  g->own = calloc(users, sizeof *g->own);
  g->ended = calloc(users, sizeof *g->ended);
  g->users = users;
  if (!g->m || !g->own || !g->ended) { sd_crowd_free((uint64_t)(uintptr_t)g); return 0; }
  return (uint64_t)(uintptr_t)g;
}

static void arrive(crowd *g, job *j) { g->ended[(g->first + g->waiting++) % g->users] = j->user; }

// Each user has connections and cookies of their own, as each person has a browser of their own.
void sd_crowd_send(uint64_t h, uint64_t one, uint32_t user, uint32_t with_cookies) {
  crowd *g = G(h);
  job *j = J(one);
  j->user = user;
  atomic_store(&j->started, 1);
  if (!g->own[user] && (g->own[user] = curl_share_init())) {
    curl_share_setopt(g->own[user], CURLSHOPT_SHARE, CURL_LOCK_DATA_CONNECT);
    curl_share_setopt(g->own[user], CURLSHOPT_SHARE, CURL_LOCK_DATA_COOKIE);
  }
  if (with_cookies && g->own[user]) {
    curl_easy_setopt(j->c, CURLOPT_SHARE, g->own[user]);
    curl_easy_setopt(j->c, CURLOPT_COOKIEFILE, "");
  }
  if (begin(j)) { arrive(g, j); return; }
  if (curl_multi_add_handle(g->m, j->c)) { end(j, CURLE_OUT_OF_MEMORY); arrive(g, j); return; }
  j->shared = g->m;
}

int32_t sd_crowd_take(uint64_t h, int32_t ms) {
  crowd *g = G(h);
  for (int64_t last = sys_now_us() + ms * 1000ll;;) {
    if (!g->waiting) {
      int running, more;
      if (curl_multi_perform(g->m, &running)) return -1;
      for (CURLMsg *m; (m = curl_multi_info_read(g->m, &more));) {
        if (m->msg != CURLMSG_DONE) continue;
        job *j = NULL;
        int code = m->data.result;
        curl_easy_getinfo(m->easy_handle, CURLINFO_PRIVATE, &j);
        curl_multi_remove_handle(g->m, j->c);
        j->shared = NULL;
        end(j, code);
        arrive(g, j);
      }
    }
    if (g->waiting) {
      uint32_t user = g->ended[g->first];
      g->first = (g->first + 1) % g->users;
      g->waiting--;
      return (int32_t)user;
    }
    int64_t left = last - sys_now_us();
    if (left <= 0) return -1;
    curl_multi_poll(g->m, NULL, 0, (int)((left + 999) / 1000), NULL);
  }
}

int64_t sd_cpu_us(void) {
  struct rusage u;
  if (getrusage(RUSAGE_SELF, &u)) return 0;
  return (u.ru_utime.tv_sec + u.ru_stime.tv_sec) * 1000000ll + u.ru_utime.tv_usec + u.ru_stime.tv_usec;
}

int64_t sd_stat(uint64_t h, uint32_t key) {
  job *j = J(h);
  switch (key) {
    case SD_STARTED: return atomic_load(&j->started);
    case SD_DONE: return atomic_load(&j->done);
    case SD_CALLED_OFF: return atomic_load(&j->cancel);
    case SD_TRUNCATED: return atomic_load(&j->truncated);
    case SD_STATUS: return atomic_load(&j->status);
    case SD_BYTES_BODY: {
      pthread_mutex_lock(&j->mu);
      int64_t n = (int64_t)j->body.n;
      pthread_mutex_unlock(&j->mu);
      return n;
    }
    case SD_NEWS: {
      pthread_mutex_lock(&j->mu);
      int64_t n = j->talk ? (int64_t)j->talk->news : 0;
      pthread_mutex_unlock(&j->mu);
      return n;
    }
    case SD_HEARD_CODE: return j->talk->now->code;
    case SD_HEARD_TEXT: return j->talk->now->text;
    case SD_HEARD_AT: return j->talk->now->at;
    case SD_LEN_HEARD: return (int64_t)j->talk->now->n;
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
    case SD_REFUSED: return j->oserr == ECONNREFUSED;
    case SD_LEN_HEAD: return (int64_t)j->hdr.n;
    case SD_LEN_SENT: return (int64_t)j->sent.n;
    case SD_LEN_ERR: return (int64_t)strlen(j->err);
    case SD_LEN_ADDR: return (int64_t)j->addr.n;
    case SD_LEN_URL: return (int64_t)j->url.n;
    case SD_GRPC: return j->talk ? j->talk->status : -1;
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
  if (what == SD_R_HEARD) return copy(&(buf){ j->talk->now->p, j->talk->now->n, 0 }, at, out, n);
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
  int fd = mkstemp(tmp);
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
  if (sys_pipe(p)) return -1;
  *rd = p[0]; *wr = p[1];
  return 0;
}

int32_t sd_watch(const uint8_t *paths, size_t n, int32_t fd) { return sys_watch(paths, n, fd); }
