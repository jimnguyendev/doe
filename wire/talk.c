// A conversation over a job of wire.c, which includes this file: a WebSocket (RFC 6455) or a gRPC call.

enum { WS = 1, GRPC };
enum { GRPC_CANCELLED = 1 };
enum { MOST = 64 << 20, REFUSAL = 16384, HEAD_MOST = 256 << 10, KEPT = 1 << 20 };
enum { HOUR_MS = 3600000, CLOSE_US = 5000000, LEAVE_US = 1000000, LAST_US = 300000, REFUSAL_US = 2000000 };
enum { MORE = 0, TEXT = 1, BINARY = 2, CLOSE = 8, PING = 9, PONG = 10 };

typedef struct heard {
  struct heard *next;
  int kind, text;
  int64_t code, at;
  size_t n;
  uint8_t p[];
} heard;

typedef struct { int need; uint8_t lo, hi; } utf8;

struct talk {
  int kind;
  char *key, *accept;

  // Shared by the two threads, under the lock of the job.
  heard *first, *last;
  size_t waiting, news, out_at;
  buf out;
  int stuffed, closing, asked, once;
  int64_t asked_at;

  // Of the thread that asks.
  heard *now;

  // Of the thread of the connection.
  int code, leaving, inside;
  uint8_t hd[14], tail[125], tx[65536];
  size_t hd_n, tail_n, tx_n, tx_at;
  uint64_t left;
  buf msg, why;
  curl_socket_t s;
  int op, mute, moved;
  utf8 u;
  int64_t sent, head;
  int head_done, is_grpc, packed, rx_paused, tx_paused, came;
  int64_t status;
  char *encoding;
};

static void talk_free(talk *t) {
  if (!t) return;
  for (heard *e = t->first, *next; e; e = next) { next = e->next; free(e); }
  free(t->now); free(t->key); free(t->accept); free(t->out.p); free(t->msg.p); free(t->why.p); free(t->encoding);
  free(t);
}

static int wrong(job *j, int code, const char *why) {
  if (!j->talk->code) { j->talk->code = code; say(j->setup, why); }
  return 0;
}

static int hear(job *j, int kind, int64_t code, int text, const void *p, size_t n) {
  talk *t = j->talk;
  heard *e = malloc(sizeof *e + n);
  if (!e) return 0;
  *e = (heard){ .kind = kind, .text = text, .code = code, .at = sys_now_us() - j->t0, .n = n };
  if (n) memcpy(e->p, p, n);
  pthread_mutex_lock(&j->mu);
  if (t->last) t->last->next = e; else t->first = e;
  t->last = e;
  t->waiting += n + sizeof *e;
  t->news++;
  t->stuffed = t->waiting >= MOST;
  pthread_cond_broadcast(&j->ended);
  pthread_mutex_unlock(&j->mu);
  j->dirty = 1;
  return 1;
}

static void empty(buf *b) {
  b->n = 0;
  if (b->cap > KEPT) { free(b->p); *b = (buf){ 0 }; }
}

static size_t unsent(const talk *t) { return t->out.n - t->out_at; }

static size_t take_out(talk *t, void *to, size_t n) {
  if (n > unsent(t)) n = unsent(t);
  if (n) memcpy(to, t->out.p + t->out_at, n);
  t->out_at += n;
  if (!unsent(t)) { empty(&t->out); t->out_at = 0; }
  else if (t->out_at > KEPT && t->out_at > t->out.n / 2) {
    memmove(t->out.p, t->out.p + t->out_at, unsent(t));
    t->out.n -= t->out_at; t->out_at = 0;
  }
  return n;
}

static int put_frame(buf *b, int op, const uint8_t *p, size_t n) {
  uint8_t h[14] = { (uint8_t)(0x80 | op) };
  size_t k = 2, was = b->n;
  if (n < 126) h[1] = (uint8_t)n;
  else {
    int wide = n < 65536 ? 2 : 8;
    h[1] = wide == 2 ? 126 : 127;
    for (int i = 0; i < wide; i++) h[k++] = (uint8_t)((uint64_t)n >> 8 * (wide - 1 - i));
  }
  h[1] |= 0x80;
  if (sys_random(h + k, 4)) return 0;
  if (!buf_add(b, h, k + 4) || !buf_add(b, p, n)) { b->n = was; return 0; }
  uint8_t *q = b->p + was + k + 4;
  for (size_t i = 0; i < n; i++) q[i] ^= h[k + (i & 3)];
  return 1;
}

static int put_close(talk *t, int code, const uint8_t *why, size_t n) {
  uint8_t b[125] = { (uint8_t)(code >> 8), (uint8_t)code };
  if (n > sizeof b - 2) for (n = sizeof b - 2; n && (why[n] & 0xc0) == 0x80;) n--;
  if (n) memcpy(b + 2, why, n);
  return put_frame(&t->out, CLOSE, b, code ? n + 2 : 0);
}

static void goodbye(job *j, int code) {
  talk *t = j->talk;
  pthread_mutex_lock(&j->mu);
  if (!t->closing && !put_close(t, code, NULL, 0)) t->mute = 1;
  t->closing = 1;
  pthread_mutex_unlock(&j->mu);
  t->leaving = 1;
}

static void broke(job *j, int code, const char *why) { wrong(j, SD_E_FRAME, why); goodbye(j, code); }

static int is_utf8(utf8 *u, const uint8_t *p, size_t n) {
  for (size_t i = 0; i < n; i++) {
    uint8_t c = p[i];
    if (u->need) {
      if (c < u->lo || c > u->hi) return 0;
      u->need--; u->lo = 0x80; u->hi = 0xbf;
    } else if (c >= 0x80) {
      if (c < 0xc2 || c > 0xf4) return 0;
      u->need = c < 0xe0 ? 1 : c < 0xf0 ? 2 : 3;
      u->lo = c == 0xe0 ? 0xa0 : c == 0xf0 ? 0x90 : 0x80;
      u->hi = c == 0xed ? 0x9f : c == 0xf4 ? 0x8f : 0xbf;
    }
  }
  return 1;
}

static size_t head_size(const talk *t) {
  if (t->hd_n < 2) return 2;
  int l = t->hd[1] & 127;
  return 2 + (l == 126 ? 2 : l == 127 ? 8 : 0) + (t->hd[1] & 128 ? 4 : 0);
}

static int frame_begins(job *j) {
  talk *t = j->talk;
  int op = t->hd[0] & 15, end = t->hd[0] & 128, l = t->hd[1] & 127;
  t->left = l < 126 ? (uint64_t)l : 0;
  for (int i = 0; i < (l == 126 ? 2 : l == 127 ? 8 : 0); i++) t->left = t->left << 8 | t->hd[2 + i];
  const char *bad = t->hd[0] & 0x70 ? "a frame uses an extension that was not agreed on"
                  : t->hd[1] & 128 ? "a frame of a server must not be masked"
                  : (op > BINARY && op < CLOSE) || op > PONG ? "a frame is of an unknown kind"
                  : op >= CLOSE && (!end || l > 125) ? "a control frame is too long or in pieces"
                  : op == MORE && !t->op ? "a message goes on that never began"
                  : (op == TEXT || op == BINARY) && t->op ? "a message begins inside another"
                  : t->left >> 63 ? "the length of a frame is impossible" : NULL;
  if (bad) { broke(j, 1002, bad); return 0; }
  if (op >= CLOSE) { t->tail_n = 0; return 1; }
  if (t->left > MOST - t->msg.n) { broke(j, 1009, "a message is larger than 64 MB"); return 0; }
  if (op) { t->op = op; t->u = (utf8){ 0 }; }
  return 1;
}

static int frame_bytes(job *j, const uint8_t *p, size_t n) {
  talk *t = j->talk;
  if (!n) return 1;
  if ((t->hd[0] & 15) >= CLOSE) { memcpy(t->tail + t->tail_n, p, n); t->tail_n += n; return 1; }
  if (t->op == TEXT && !is_utf8(&t->u, p, n)) { broke(j, 1007, "a text is not UTF-8"); return 0; }
  if (!buf_add(&t->msg, p, n)) { broke(j, 1009, "there is not enough memory for a message"); return 0; }
  return 1;
}

static int may_close_with(int code) { return (code >= 1000 && code <= 1003) || (code >= 1007 && code <= 1014) || (code >= 3000 && code <= 4999); }

static void closed_by_server(job *j) {
  talk *t = j->talk;
  int code = t->tail_n >= 2 ? t->tail[0] << 8 | t->tail[1] : 1005;
  size_t n = t->tail_n >= 2 ? t->tail_n - 2 : 0;
  utf8 u = { 0 };
  if (t->tail_n == 1 || (t->tail_n && !may_close_with(code))) { broke(j, 1002, "it closed with a code that is not allowed"); return; }
  if (!is_utf8(&u, t->tail + 2, n) || u.need) { broke(j, 1007, "its reason for closing is not UTF-8"); return; }
  hear(j, SD_H_CLOSED, code, 1, t->tail + 2, n);
  goodbye(j, t->tail_n ? code : 0);
}

static void frame_ends(job *j) {
  talk *t = j->talk;
  switch (t->hd[0] & 15) {
    case CLOSE: closed_by_server(j); return;
    case PONG: return;
    case PING:
      pthread_mutex_lock(&j->mu);
      if (!t->closing && unsent(t) < MOST) put_frame(&t->out, PONG, t->tail, t->tail_n);
      pthread_mutex_unlock(&j->mu);
      return;
  }
  if (!(t->hd[0] & 128)) return;
  if (t->op == TEXT && t->u.need) { broke(j, 1007, "a text is not UTF-8"); return; }
  if (!hear(j, SD_H_CAME, 0, t->op == TEXT, t->msg.p, t->msg.n)) { broke(j, 1009, "there is not enough memory for a message"); return; }
  t->op = 0;
  empty(&t->msg);
}

static void frames(job *j, const uint8_t *p, size_t n) {
  talk *t = j->talk;
  while (!t->leaving) {
    if (!t->inside) {
      while (n && t->hd_n < head_size(t)) { t->hd[t->hd_n++] = *p++; n--; }
      if (t->hd_n < head_size(t) || !frame_begins(j)) return;
      t->inside = 1;
    }
    size_t k = n < t->left ? n : (size_t)t->left;
    if (!frame_bytes(j, p, k)) return;
    p += k; n -= k; t->left -= k;
    if (t->left) return;
    t->inside = 0; t->hd_n = 0;
    frame_ends(j);
  }
}

typedef struct { char *host, *port, *path, *query, *user, *pass; int secure; } site;

static void site_free(site *a) {
  curl_free(a->host); curl_free(a->port); curl_free(a->path); curl_free(a->query); curl_free(a->user); curl_free(a->pass);
}

static site site_of(job *j) {
  site a = { 0 };
  char *url = NULL, *scheme = NULL;
  CURLU *u = curl_url();
  curl_easy_getinfo(j->c, CURLINFO_EFFECTIVE_URL, &url);
  if (u && url && !curl_url_set(u, CURLUPART_URL, url, CURLU_GUESS_SCHEME)) {
    curl_url_get(u, CURLUPART_SCHEME, &scheme, 0);
    a.secure = scheme && !strcasecmp(scheme, "https");
    curl_url_get(u, CURLUPART_HOST, &a.host, 0);
    curl_url_get(u, CURLUPART_PORT, &a.port, CURLU_NO_DEFAULT_PORT);
    curl_url_get(u, CURLUPART_PATH, &a.path, 0);
    curl_url_get(u, CURLUPART_QUERY, &a.query, 0);
    curl_url_get(u, CURLUPART_USER, &a.user, CURLU_URLDECODE);
    curl_url_get(u, CURLUPART_PASSWORD, &a.pass, CURLU_URLDECODE);
  }
  curl_free(scheme);
  curl_url_cleanup(u);
  return a;
}

static int is_address(const char *host) { return strchr(host, ':') || !host[strspn(host, "0123456789.")]; }

static int within(const char *host, const char *domain, size_t n) {
  size_t h = strlen(host);
  if (h < n || strncasecmp(host + h - n, domain, n)) return 0;
  return h == n || (host[h - n - 1] == '.' && !is_address(host));
}

static int is_trusted(const site *a) {
  return a->secure || !strcasecmp(a->host, "localhost") || !strcmp(a->host, "127.0.0.1") || !strcmp(a->host, "[::1]");
}

static const char *HTTP_ONLY = "#HttpOnly_";

// libcurl's lines, as same_cookie reads them. It sends the cookies itself, but not over a connection it was only asked to open.
static size_t cookie_for(const site *a, const char *line, const char **pair) {
  const char *f[7];
  size_t n[7];
  if (!strncmp(line, HTTP_ONLY, strlen(HTTP_ONLY))) line += strlen(HTTP_ONLY);
  for (int i = 0; i < 7; i++) {
    f[i] = line; n[i] = strcspn(line, "\t");
    if (!line[n[i]] && i < 5) return 0;
    line += n[i] + (line[n[i]] ? 1 : 0);
  }
  int tail = !strncmp(f[1], "TRUE", 4);
  if (n[0] && *f[0] == '.') { f[0]++; n[0]--; }
  if (!within(a->host, f[0], n[0]) || (!tail && strlen(a->host) != n[0])) return 0;
  if (strncmp(a->path, f[2], n[2]) || (n[2] && f[2][n[2] - 1] != '/' && a->path[n[2]] && a->path[n[2]] != '/')) return 0;
  if (!strncmp(f[3], "TRUE", 4) && !is_trusted(a)) return 0;
  long long end = atoll(f[4]);
  if (end && end <= (long long)time(NULL)) return 0;
  *pair = f[5];
  return n[2] + 1;
}

static void add_cookies(job *j, const site *a, buf *to) {
  const char *pair;
  size_t longest = 0, n = 0;
  for (struct curl_slist *l = j->had; l; l = l->next) if ((n = cookie_for(a, l->data, &pair)) > longest) longest = n;
  for (const char *before = "Cookie: "; longest; longest--)
    for (struct curl_slist *l = j->had; l; l = l->next) {
      if (cookie_for(a, l->data, &pair) != longest) continue;
      size_t name = strcspn(pair, "\t");
      buf_add(to, before, strlen(before)); buf_add(to, pair, name); buf_add(to, "=", 1);
      if (pair[name]) buf_add(to, pair + name + 1, strlen(pair + name + 1));
      before = "; ";
    }
}

static char *trimmed(char *s) {
  while (*s == ' ' || *s == '\t') s++;
  for (size_t n = strlen(s); n && (s[n - 1] == ' ' || s[n - 1] == '\t'); n--) s[n - 1] = 0;
  return s;
}

static void take_cookie(job *j, const site *a, char *s) {
  char *name = s, *value = NULL, *domain = "", *path = "";
  long long end = 0, now = (long long)time(NULL);
  int secure = 0, hidden = 0, aged = 0;
  for (char *next = s; next; ) {
    char *one = next;
    next = strchr(one, ';');
    if (next) *next++ = 0;
    char *v = strchr(one, '=');
    if (v) { *v++ = 0; v = trimmed(v); }
    one = trimmed(one);
    if (!value) {
      if (!v || !*one) return;
      name = one; value = v;
    } else if (!strcasecmp(one, "secure")) secure = 1;
    else if (!strcasecmp(one, "httponly")) hidden = 1;
    else if (!v) continue;
    else if (!strcasecmp(one, "domain")) domain = *v == '.' ? v + 1 : v;
    else if (!strcasecmp(one, "path")) path = v;
    else if (!strcasecmp(one, "max-age")) { long long age = atoll(v); end = age <= 0 ? 1 : age > INT32_MAX ? now + INT32_MAX : now + age; aged = 1; }
    else if (!strcasecmp(one, "expires") && !aged) { long long at = (long long)curl_getdate(v, NULL); end = at < 0 ? 0 : at ? at : 1; }
  }
  if (!value || strpbrk(name, "\t") || strpbrk(value, "\t") || (secure && !is_trusted(a))) return;
  if (*domain && strcasecmp(domain, a->host) && (!strchr(domain, '.') || !within(a->host, domain, strlen(domain)))) return;
  const char *slash = strrchr(a->path, '/');
  int usual = *path != '/', dir = slash && slash > a->path ? (int)(slash - a->path) : 1;
  size_t room = strlen(s) + strlen(name) + strlen(value) + strlen(domain) + strlen(path) + strlen(a->host) + strlen(a->path) + 128;
  char *line = malloc(room);
  if (!line) return;
  snprintf(line, room, "%s%s%s\t%s\t%.*s\t%s\t%lld\t%s\t%s", hidden ? HTTP_ONLY : "", *domain ? "." : "", *domain ? domain : a->host, *domain ? "TRUE" : "FALSE",
           usual ? dir : (int)strlen(path), usual ? a->path : path, secure ? "TRUE" : "FALSE", end, name, value);
  curl_easy_setopt(j->c, CURLOPT_COOKIELIST, line);
  free(line);
  j->set_cookie = 1;
}

static void put(buf *b, const char *s) { buf_add(b, s, strlen(s)); }

static void put_base64(buf *b, const uint8_t *p, size_t n) {
  static const char *digit = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (size_t i = 0; i < n; i += 3) {
    uint32_t v = (uint32_t)p[i] << 16 | (i + 1 < n ? (uint32_t)p[i + 1] << 8 : 0) | (i + 2 < n ? p[i + 2] : 0);
    char four[4] = { digit[v >> 18], digit[v >> 12 & 63], i + 1 < n ? digit[v >> 6 & 63] : '=', i + 2 < n ? digit[v & 63] : '=' };
    buf_add(b, four, 4);
  }
}

static int asks_for(const job *j, const char *name) {
  for (struct curl_slist *l = j->head; l; l = l->next) {
    size_t n = strlen(name);
    if (!strncasecmp(l->data, name, n) && (l->data[n] == ':' || l->data[n] == ';')) return 1;
  }
  return 0;
}

static void write_upgrade(job *j, const site *a) {
  buf *b = &j->sent;
  const char *user = j->login ? j->login : a->user, *pass = j->login ? j->password : a->pass;
  b->n = 0;
  put(b, "GET "); put(b, a->path);
  if (a->query) { put(b, "?"); put(b, a->query); }
  put(b, " HTTP/1.1\r\n");
  if (!asks_for(j, "Host")) {
    put(b, "Host: "); put(b, a->host);
    if (a->port) { put(b, ":"); put(b, a->port); }
    put(b, "\r\n");
  }
  if (user && !asks_for(j, "Authorization")) {
    buf both = { 0 };
    put(&both, user); put(&both, ":"); put(&both, pass ? pass : "");
    put(b, "Authorization: Basic "); put_base64(b, both.p, both.n); put(b, "\r\n");
    free(both.p);
  }
  for (struct curl_slist *l = j->head; l; l = l->next) {
    size_t n = strlen(l->data), name = strcspn(l->data, ":;");
    if (l->data[name] == ':' && !l->data[name + 1 + strspn(l->data + name + 1, " ")]) continue;
    buf_add(b, l->data, l->data[name] == ';' ? name : n);
    put(b, l->data[name] == ';' ? ":\r\n" : "\r\n");
  }
  size_t before = b->n;
  add_cookies(j, a, b);
  if (b->n > before) put(b, "\r\n");
  put(b, "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ");
  put(b, j->talk->key);
  put(b, "\r\n\r\n");
}

static int hold(job *j, int events, int64_t until) {
  int64_t left = until ? until - sys_now_us() : HOUR_MS * 1000ll, ms = (left + 999) / 1000;
  if (left <= 0) return CURLE_OPERATION_TIMEDOUT;
  int poke = to_wait(j);
  if (j->dirty && j->fd >= 0 && poke < ms) ms = poke;
  struct curl_waitfd w = { .fd = j->talk->s, .events = (short)events };
  curl_multi_poll(j->m, &w, events ? 1 : 0, ms > HOUR_MS ? HOUR_MS : (int)ms, NULL);
  return atomic_load(&j->cancel) ? CURLE_ABORTED_BY_CALLBACK : 0;
}

// More bytes at the end of b. CURLE_GOT_NOTHING is the end of the connection.
static int receive(job *j, buf *b, int64_t until) {
  uint8_t in[16384];
  for (size_t n = 0;;) {
    int r = curl_easy_recv(j->c, in, sizeof in, &n);
    if (!r) return !n ? CURLE_GOT_NOTHING : buf_add(b, in, n) ? 0 : CURLE_OUT_OF_MEMORY;
    if (r != CURLE_AGAIN) return r;
    if ((r = hold(j, CURL_WAIT_POLLIN, until))) return r;
  }
}

static char *header_of(const buf *h, const char *name) {
  char *v = NULL;
  for (size_t at = 0; at < h->n && !v;) {
    const uint8_t *nl = memchr(h->p + at, '\n', h->n - at);
    size_t n = nl ? (size_t)(nl - h->p) + 1 - at : h->n - at;
    v = value_of((char *)h->p + at, n, name);
    at += n;
  }
  return v;
}

static int lists(const char *list, const char *word, int exact) {
  for (size_t n = strlen(word); list && *list; ) {
    list += strspn(list, ", \t");
    size_t k = strcspn(list, ", \t");
    if (k == n && !(exact ? strncmp(list, word, n) : strncasecmp(list, word, n))) return 1;
    list += k;
  }
  return 0;
}

static int offered(job *j, const char *protocol) {
  int found = 0;
  for (struct curl_slist *l = j->head; l && !found; l = l->next) {
    char *v = value_of(l->data, strlen(l->data), "sec-websocket-protocol");
    found = v && lists(v, protocol, 1);
    free(v);
  }
  return found;
}

static int agreed(job *j) {
  char *upgrade = header_of(&j->hdr, "upgrade"), *connection = header_of(&j->hdr, "connection"), *accept = header_of(&j->hdr, "sec-websocket-accept");
  char *extensions = header_of(&j->hdr, "sec-websocket-extensions"), *protocol = header_of(&j->hdr, "sec-websocket-protocol");
  const char *bad = !lists(upgrade, "websocket", 0) || !lists(connection, "upgrade", 0) ? "it does not say that it upgrades to websocket"
                  : !accept || strcmp(accept, j->talk->accept) ? "Sec-WebSocket-Accept does not belong to the key that was sent"
                  : extensions && *extensions ? "it uses an extension nobody asked for"
                  : protocol && *protocol && !offered(j, protocol) ? "it chose a subprotocol nobody asked for" : NULL;
  free(upgrade); free(connection); free(accept); free(extensions); free(protocol);
  return bad ? wrong(j, SD_E_UPGRADE, bad) : 1;
}

static size_t unchunked(uint8_t *p, size_t n) {
  size_t at = 0, to = 0;
  while (at < n) {
    uint8_t *nl = memchr(p + at, '\n', n - at);
    size_t k = nl ? strtoul((char *)p + at, NULL, 16) : 0;
    if (!k) break;
    at = (size_t)(nl - p) + 1;
    if (k > n - at) k = n - at;
    memmove(p + to, p + at, k);
    to += k; at += k + 2;
  }
  return to;
}

static int refusal(job *j, buf *rest, int64_t until) {
  char *length = header_of(&j->hdr, "content-length"), *coding = header_of(&j->hdr, "transfer-encoding");
  int chunked = lists(coding, "chunked", 0), r = 0;
  size_t want = length ? (size_t)strtoull(length, NULL, 10) : SIZE_MAX, most = 2 * REFUSAL;
  int64_t last = sys_now_us() + REFUSAL_US;
  if (want > most) want = most;
  if (until && until < last) last = until;
  while (!r && rest->n < want && !(chunked && rest->n >= 5 && !memcmp(rest->p + rest->n - 5, "0\r\n\r\n", 5))) r = receive(j, rest, last);
  free(length); free(coding);
  if (r == CURLE_ABORTED_BY_CALLBACK) return r;
  j->cap = REFUSAL;
  size_t n = rest->n;
  if (chunked && buf_add(rest, "", 1)) n = unchunked(rest->p, n);
  keep(j, rest->p, n);
  return SD_E_REFUSED;
}

static int read_head(job *j, buf *rest, int64_t until) {
  buf *h = &j->hdr;
  h->n = 0;
  for (size_t from = 0;;) {
    for (size_t i = from; i + 4 <= h->n; i++) {
      if (memcmp(h->p + i, "\r\n\r\n", 4)) continue;
      size_t n = i + 4;
      int code = h->n > 12 ? atoi((char *)h->p + 9) : 0;
      atomic_store(&j->status, code);
      if (code / 100 == 1 && code != 101) { memmove(h->p, h->p + n, h->n - n); h->n -= n; i = (size_t)-1; continue; }
      int ok = buf_add(rest, h->p + n, h->n - n);
      h->n = n;
      return ok ? 0 : CURLE_OUT_OF_MEMORY;
    }
    from = h->n > 3 ? h->n - 3 : 0;
    if (h->n > HEAD_MOST) { h->n = 0; say(j->err, "the head of its answer does not end"); return CURLE_RECV_ERROR; }
    int r = receive(j, h, until);
    if (r == CURLE_GOT_NOTHING && h->n) { say(j->err, "the head of its answer is not whole"); return CURLE_RECV_ERROR; }
    if (r) return r;
    if (memcmp(h->p, "HTTP/1.", h->n < 7 ? h->n : 7)) { h->n = 0; return CURLE_WEIRD_SERVER_REPLY; }
  }
}

static int open_up(job *j, const site *a, buf *rest) {
  int64_t until = j->limit_ms > 0 ? j->t0 + j->limit_ms * 1000 : 0;
  int r = 0;
  write_upgrade(j, a);
  for (size_t at = 0, n; at < j->sent.n; at += n) {
    n = 0;
    r = curl_easy_send(j->c, j->sent.p + at, j->sent.n - at, &n);
    if (r == CURLE_AGAIN) r = hold(j, CURL_WAIT_POLLOUT, until);
    if (r) return r;
  }
  j->talk->sent = sys_now_us() - j->t0;
  if ((r = read_head(j, rest, until))) return r;
  j->talk->head = sys_now_us() - j->t0;
  for (size_t at = 0; j->jar && at < j->hdr.n;) {
    size_t n = (size_t)((uint8_t *)memchr(j->hdr.p + at, '\n', j->hdr.n - at) - j->hdr.p) + 1 - at;
    char *v = value_of((char *)j->hdr.p + at, n, "set-cookie");
    if (v) take_cookie(j, a, v);
    free(v);
    at += n;
  }
  if (atomic_load(&j->status) != 101) return refusal(j, rest, until);
  return agreed(j) ? 0 : j->talk->code;
}

static int send_out(job *j) {
  talk *t = j->talk;
  for (int i = 0; i < 64; i++) {
    if (t->tx_at == t->tx_n) {
      pthread_mutex_lock(&j->mu);
      t->tx_n = take_out(t, t->tx, sizeof t->tx);
      pthread_mutex_unlock(&j->mu);
      t->tx_at = 0;
      if (!t->tx_n) return 0;
    }
    size_t n = 0;
    int r = curl_easy_send(j->c, t->tx + t->tx_at, t->tx_n - t->tx_at, &n);
    if (r == CURLE_AGAIN) return 1;
    if (r) {
      // What the server said before it went away can still be read.
      pthread_mutex_lock(&j->mu);
      t->mute = t->closing = 1;
      empty(&t->out); t->out_at = 0;
      pthread_mutex_unlock(&j->mu);
      t->tx_n = t->tx_at = 0;
      return 0;
    }
    t->tx_at += n;
    t->moved = 1;
  }
  return 1;
}

static int chat(job *j) {
  talk *t = j->talk;
  uint8_t in[65536];
  int r = 0;
  for (int64_t until = 0;;) {
    t->moved = 0;
    int full = send_out(j), more = 0;
    pthread_mutex_lock(&j->mu);
    int deaf = t->stuffed && !t->leaving, closing = t->asked || t->leaving || (t->mute && !deaf);
    pthread_mutex_unlock(&j->mu);
    if (!deaf) {
      size_t n = 0;
      r = curl_easy_recv(j->c, in, sizeof in, &n);
      if (r != CURLE_AGAIN && (r || !n)) break;
      if (!r) { more = 1; frames(j, in, n); }
    }
    if (closing && (!until || t->moved || (more && !t->leaving && !t->mute))) until = sys_now_us() + (t->leaving || t->mute ? LEAVE_US : CLOSE_US);
    if (more && !(until && sys_now_us() >= until)) { to_wait(j); if (atomic_load(&j->cancel)) return CURLE_ABORTED_BY_CALLBACK; continue; }
    r = hold(j, (deaf ? 0 : CURL_WAIT_POLLIN) | (full ? CURL_WAIT_POLLOUT : 0), until);
    if (r == CURLE_OPERATION_TIMEDOUT) break;
    if (r) return r;
  }
  if (t->leaving) return t->code;
  pthread_mutex_lock(&j->mu);
  int asked = t->asked;
  pthread_mutex_unlock(&j->mu);
  if (asked) { hear(j, SD_H_CLOSED, 1006, 1, NULL, 0); return 0; }
  wrong(j, SD_E_ENDED, "");
  return t->code;
}

static int talk_ws(job *j) {
  CURL *c = j->c;
  curl_easy_setopt(c, CURLOPT_CONNECT_ONLY, 1L);
  curl_easy_setopt(c, CURLOPT_HTTP_VERSION, (long)CURL_HTTP_VERSION_1_1);
  curl_easy_setopt(c, CURLOPT_HTTPPROXYTUNNEL, 1L);
  curl_easy_setopt(c, CURLOPT_SUPPRESS_CONNECT_HEADERS, 1L);
  if (curl_multi_add_handle(j->m, c)) return CURLE_OUT_OF_MEMORY;
  int code = drive(j);
  site a = { 0 };
  buf rest = { 0 };
  if (!code) {
    a = site_of(j);
    if (!a.host || !a.path || curl_easy_getinfo(c, CURLINFO_ACTIVESOCKET, &j->talk->s) || j->talk->s == CURL_SOCKET_BAD) code = CURLE_COULDNT_CONNECT;
  }
  if (!code) code = open_up(j, &a, &rest);
  if (!code) {
    hear(j, SD_H_OPEN, 101, 1, j->hdr.p, j->hdr.n);
    frames(j, rest.p, rest.n);
    free(rest.p); rest = (buf){ 0 };
    code = chat(j);
    if (code == CURLE_ABORTED_BY_CALLBACK) { hear(j, SD_H_CLOSED, 1006, 1, NULL, 0); code = 0; }
  }
  free(rest.p);
  site_free(&a);
  curl_multi_remove_handle(j->m, c);
  return code;
}

static size_t on_say(char *p, size_t s, size_t n, void *u) {
  job *j = u;
  talk *t = j->talk;
  pthread_mutex_lock(&j->mu);
  size_t k = take_out(t, p, s * n);
  if (!k && !t->closing) { t->tx_paused = 1; k = CURL_READFUNC_PAUSE; }
  pthread_mutex_unlock(&j->mu);
  return k;
}

static int on_call_debug(CURL *c, curl_infotype kind, char *p, size_t n, void *u) {
  job *j = u;
  const char *nl = kind == CURLINFO_HEADER_OUT ? memchr(p, '\n', n) : NULL;
  if (nl && nl - p > 10 && !memcmp(nl - 10, " HTTP/1.1\r", 10) && memcmp(p, "CONNECT ", 8)) wrong(j, SD_E_HTTP1, "");
  return on_debug(c, kind, p, n, u);
}

static void take_message(buf *to, const char *s, int shown) {
  for (; *s; s++) {
    char hex[3] = { 0 };
    uint8_t c = (uint8_t)*s;
    if (c == '%' && isxdigit((uint8_t)s[1]) && isxdigit((uint8_t)s[2])) { memcpy(hex, s + 1, 2); c = (uint8_t)strtoul(hex, NULL, 16); s += 2; }
    if (shown && (c < ' ' || c == 127)) c = ' ';
    buf_add(to, &c, 1);
  }
}

static int calls_back(job *j) {
  talk *t = j->talk;
  char *mime = header_of(&j->hdr, "content-type");
  t->head_done = 1;
  t->is_grpc = atomic_load(&j->status) == 200 && mime && !strncasecmp(mime, "application/grpc", 16);
  free(mime);
  t->encoding = header_of(&j->hdr, "grpc-encoding");
  return !t->is_grpc || hear(j, SD_H_OPEN, 200, 1, j->hdr.p, j->hdr.n);
}

static size_t on_call_head(char *p, size_t s, size_t n, void *u) {
  job *j = u;
  talk *t = j->talk;
  size_t len = s * n;
  t->came = 1;
  buf line = { 0 };
  char *v;
  if (len > 5 && !memcmp(p, "HTTP/", 5)) t->head_done = 0;
  else if (len <= 2) {
    if (t->head_done || atomic_load(&j->status) / 100 == 1) return len;
    return on_head(p, s, n, u) == len && calls_back(j) ? len : 0;
  }
  if ((v = value_of(p, len, "grpc-status"))) {
    char *end;
    long code = strtol(v, &end, 10);
    t->status = *v && !*end && code >= 0 ? code : 2;
  } else if ((v = value_of(p, len, "grpc-message"))) {
    t->why.n = 0;
    take_message(&t->why, v, 0);
    put(&line, "grpc-message: "); take_message(&line, v, 1); put(&line, "\r\n");
  }
  free(v);
  const char *text = line.n ? (char *)line.p : p;
  size_t k = line.n ? line.n : len;
  int ok;
  if (t->head_done) {
    if (j->hdr.n >= 2) j->hdr.n -= 2;
    ok = buf_add(&j->hdr, text, k) && buf_add(&j->hdr, "\r\n", 2);
  } else ok = on_head((char *)text, 1, k, u) == k;
  free(line.p);
  return ok ? len : 0;
}

static int unzip(job *j, const buf *in, buf *out) {
  z_stream z = { .next_in = in->p, .avail_in = (uInt)in->n };
  uint8_t b[65536];
  int r = inflateInit2(&z, 15 + 32);
  while (r == Z_OK) {
    z.next_out = b; z.avail_out = sizeof b;
    r = inflate(&z, Z_NO_FLUSH);
    if (r != Z_OK && r != Z_STREAM_END) break;
    if (out->n + sizeof b - z.avail_out > MOST) { inflateEnd(&z); return wrong(j, SD_E_MESSAGE, "it is larger than 64 MB when unpacked"); }
    if (!buf_add(out, b, sizeof b - z.avail_out)) break;
  }
  inflateEnd(&z);
  return r == Z_STREAM_END ? 1 : wrong(j, SD_E_MESSAGE, "it says it is packed with gzip, but it cannot be unpacked");
}

static int message_begins(job *j) {
  talk *t = j->talk;
  char why[200];
  t->left = (uint64_t)t->hd[1] << 24 | (uint64_t)t->hd[2] << 16 | (uint64_t)t->hd[3] << 8 | t->hd[4];
  t->packed = t->hd[0] == 1;
  if (t->hd[0] > 1) return wrong(j, SD_E_MESSAGE, "it does not begin as a gRPC message does");
  if (t->left > MOST) return wrong(j, SD_E_MESSAGE, "it is larger than 64 MB");
  if (t->packed && (!t->encoding || (strcasecmp(t->encoding, "gzip") && strcasecmp(t->encoding, "deflate")))) {
    snprintf(why, sizeof why, "it is packed with %.60s, and Doe unpacks only gzip and deflate", t->encoding ? t->encoding : "something the server does not name");
    return wrong(j, SD_E_MESSAGE, why);
  }
  return 1;
}

static int message_ends(job *j) {
  talk *t = j->talk;
  buf whole = { 0 };
  if (t->packed && !unzip(j, &t->msg, &whole)) { free(whole.p); return 0; }
  const buf *m = t->packed ? &whole : &t->msg;
  int ok = hear(j, SD_H_CAME, 0, 0, m->p, m->n);
  free(whole.p);
  empty(&t->msg);
  return ok ? 1 : wrong(j, SD_E_MESSAGE, "there is not enough memory for it");
}

static size_t on_call_body(char *p, size_t s, size_t n, void *u) {
  job *j = u;
  talk *t = j->talk;
  size_t len = s * n, at = 0;
  if (!t->is_grpc) return keep(j, p, len) ? len : 0;
  pthread_mutex_lock(&j->mu);
  t->rx_paused = t->stuffed;
  pthread_mutex_unlock(&j->mu);
  if (t->rx_paused) return CURL_WRITEFUNC_PAUSE;
  t->came = 1;
  while (at < len || (t->inside && !t->left)) {
    if (!t->inside) {
      t->hd[t->hd_n++] = (uint8_t)p[at++];
      if (t->hd_n < 5) continue;
      if (!message_begins(j)) return 0;
      t->inside = 1;
    }
    size_t k = len - at < t->left ? len - at : (size_t)t->left;
    if (!buf_add(&t->msg, p + at, k)) { wrong(j, SD_E_MESSAGE, "there is not enough memory for it"); return 0; }
    at += k; t->left -= k;
    if (t->left) break;
    t->inside = 0; t->hd_n = 0;
    if (!message_ends(j)) return 0;
  }
  return len;
}

// The way out is opened before every round, also with nothing to send: around 8.5 libcurl hands over nothing
// of what came in for as long as sending is paused. What it holds back then it does not wake us for, so there
// is no waiting before two rounds brought nothing.
static void resume(job *j) {
  talk *t = j->talk;
  pthread_mutex_lock(&j->mu);
  int rx = t->rx_paused && !t->stuffed, tx = t->tx_paused;
  pthread_mutex_unlock(&j->mu);
  if (rx) t->rx_paused = 0;
  t->tx_paused = t->came = 0;
  if (rx || tx) curl_easy_pause(j->c, t->rx_paused ? CURLPAUSE_RECV : CURLPAUSE_CONT);
}

// When to give up: a while after our last word, until the server agrees, or until the end when it owes one answer.
static int64_t due(job *j) {
  talk *t = j->talk;
  pthread_mutex_lock(&j->mu);
  int counts = j->limit_ms > 0 && t->asked && (t->once || !t->head_done);
  int64_t from = t->asked_at > j->t0 ? t->asked_at : j->t0;
  pthread_mutex_unlock(&j->mu);
  return counts ? from + j->limit_ms * 1000 : 0;
}

static int drive_call(job *j) {
  talk *t = j->talk;
  int running = 1, left, code = CURLE_ABORTED_BY_CALLBACK;
  int64_t until = 0;
  for (int quiet = 0; !atomic_load(&j->cancel);) {
    resume(j);
    if (curl_multi_perform(j->m, &running)) { code = CURLE_OUT_OF_MEMORY; break; }
    int64_t now = sys_now_us();
    if (!running || t->code || (until && now >= until)) break;
    if (!until && t->head_done && t->status >= 0) {
      // The server has said the last word. One that answers early may still wait for the end of ours.
      pthread_mutex_lock(&j->mu);
      t->closing = 1;
      empty(&t->out); t->out_at = 0;
      pthread_mutex_unlock(&j->mu);
      until = now + LAST_US;
      continue;
    }
    int64_t last = until ? until : due(j);
    if (last && now >= last) { code = CURLE_OPERATION_TIMEDOUT; break; }
    int ms = to_wait(j);
    if (!j->dirty || j->fd < 0) ms = HOUR_MS;
    if (last && (last - now) / 1000 + 1 < ms) ms = (int)((last - now) / 1000) + 1;
    quiet = t->came ? 0 : quiet + 1;
    if (quiet > 1) { curl_multi_poll(j->m, NULL, 0, ms, NULL); quiet = 0; }
  }
  for (CURLMsg *m; (m = curl_multi_info_read(j->m, &left));) if (m->msg == CURLMSG_DONE) code = m->data.result;
  return code;
}

// What libcurl calls it when the other side does not understand HTTP/2 differs from one version to the next.
static int broke_off(CURL *c, int code) {
  int64_t proxy = lng(c, CURLINFO_HTTP_CONNECTCODE);
  if (proxy && proxy / 100 != 2) return 0;
  return code == CURLE_HTTP2 || code == CURLE_UNSUPPORTED_PROTOCOL || code == CURLE_PARTIAL_FILE || code == CURLE_SEND_ERROR || code == CURLE_RECV_ERROR;
}

static int talk_grpc(job *j) {
  talk *t = j->talk;
  CURL *c = j->c;
  char *url = NULL;
  curl_easy_getinfo(c, CURLINFO_EFFECTIVE_URL, &url);
  int tls = url && !strncasecmp(url, "https:", 6);
  curl_easy_setopt(c, CURLOPT_HTTP_VERSION, (long)(tls ? CURL_HTTP_VERSION_2TLS : CURL_HTTP_VERSION_2_PRIOR_KNOWLEDGE));
  curl_easy_setopt(c, CURLOPT_TIMEOUT_MS, 0L);
  curl_easy_setopt(c, CURLOPT_HTTPPROXYTUNNEL, 1L);
  curl_easy_setopt(c, CURLOPT_SUPPRESS_CONNECT_HEADERS, 1L);
  curl_easy_setopt(c, CURLOPT_UPLOAD, 1L);
  curl_easy_setopt(c, CURLOPT_INFILESIZE_LARGE, (curl_off_t)-1);
  curl_easy_setopt(c, CURLOPT_READFUNCTION, on_say);
  curl_easy_setopt(c, CURLOPT_READDATA, j);
  curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, on_call_body);
  curl_easy_setopt(c, CURLOPT_HEADERFUNCTION, on_call_head);
  curl_easy_setopt(c, CURLOPT_DEBUGFUNCTION, on_call_debug);
  j->cap = REFUSAL;
  if (curl_multi_add_handle(j->m, c)) return CURLE_OUT_OF_MEMORY;
  int code = drive_call(j);
  curl_multi_remove_handle(j->m, c);
  if (t->code) return t->code;
  if (t->head_done && t->status >= 0) {
    if (!t->status && (t->inside || t->hd_n)) { wrong(j, SD_E_MESSAGE, "it ends too early"); return t->code; }
    hear(j, SD_H_CLOSED, t->status, 1, t->why.p, t->why.n);
    return 0;
  }
  if (atomic_load(&j->cancel)) return t->is_grpc && hear(j, SD_H_CLOSED, GRPC_CANCELLED, 1, NULL, 0) ? 0 : CURLE_ABORTED_BY_CALLBACK;
  if (code == CURLE_OPERATION_TIMEDOUT) return code;
  if (!t->head_done && !tls && broke_off(c, code)) { wrong(j, SD_E_NOT_HTTP2, ""); return t->code; }
  if (!t->head_done) return code ? code : CURLE_GOT_NOTHING;
  wrong(j, t->is_grpc ? SD_E_NO_STATUS : SD_E_NOT_GRPC, !code ? "" : j->err[0] ? j->err : curl_easy_strerror(code));
  return t->code;
}

static int converse(job *j) { return j->talk->kind == WS ? talk_ws(j) : talk_grpc(j); }

void sd_talk(uint64_t h, uint32_t kind, const uint8_t *key, size_t kn, const uint8_t *accept, size_t an) {
  talk *t = calloc(1, sizeof *t);
  if (!t) { say(J(h)->setup, "There is not enough memory for this connection."); return; }
  t->kind = (int)kind;
  t->key = cstr(key, kn); t->accept = cstr(accept, an);
  t->status = -1;
  J(h)->talk = t;
}

static void wake(job *j) { if (j->m) curl_multi_wakeup(j->m); }

int32_t sd_say(uint64_t h, const uint8_t *p, size_t n, uint32_t text) {
  job *j = J(h);
  talk *t = j->talk;
  if (!t || atomic_load(&j->done) || n > MOST) return 0;
  pthread_mutex_lock(&j->mu);
  int ok = !t->closing && (!unsent(t) || n <= MOST - (unsent(t) < MOST ? unsent(t) : MOST));
  if (ok && t->kind == WS) ok = put_frame(&t->out, text ? TEXT : BINARY, p, n);
  else if (ok) {
    uint8_t head[5] = { 0, (uint8_t)(n >> 24), (uint8_t)(n >> 16), (uint8_t)(n >> 8), (uint8_t)n };
    size_t was = t->out.n;
    ok = buf_add(&t->out, head, sizeof head) && buf_add(&t->out, p, n);
    if (!ok) t->out.n = was;
  }
  pthread_mutex_unlock(&j->mu);
  if (ok) wake(j);
  return ok;
}

void sd_close(uint64_t h, uint32_t code, const uint8_t *why, size_t n) {
  job *j = J(h);
  talk *t = j->talk;
  if (!t) return;
  pthread_mutex_lock(&j->mu);
  if (!t->closing) {
    t->closing = t->asked = 1;
    t->asked_at = sys_now_us();
    if (t->kind == WS) put_close(t, (int)(code & 0xffff), why, n);
  }
  pthread_mutex_unlock(&j->mu);
  wake(j);
}

void sd_once(uint64_t h) {
  job *j = J(h);
  if (!j->talk) return;
  pthread_mutex_lock(&j->mu);
  j->talk->once = 1;
  pthread_mutex_unlock(&j->mu);
  wake(j);
}

// Moves on to the next thing that was heard, and says what kind it is.
int32_t sd_next(uint64_t h) {
  job *j = J(h);
  talk *t = j->talk;
  if (!t) return 0;
  free(t->now);
  pthread_mutex_lock(&j->mu);
  heard *e = t->now = t->first;
  int eased = 0;
  if (e) {
    t->first = e->next;
    if (!t->first) t->last = NULL;
    t->waiting -= e->n + sizeof *e;
    t->news--;
    eased = t->stuffed && t->waiting < MOST / 2;
    if (eased) t->stuffed = 0;
  }
  pthread_mutex_unlock(&j->mu);
  if (eased) wake(j);
  return e ? e->kind : 0;
}

int32_t sd_await(uint64_t h, int64_t ms) {
  job *j = J(h);
  int64_t until = sys_now_us() + (ms > 0 ? ms : 0) * 1000, left;
  int news = 0;
  if (!atomic_load(&j->started)) return 0;
  pthread_mutex_lock(&j->mu);
  while (!(news = atomic_load(&j->done) || (j->talk && j->talk->first)) && (left = until - sys_now_us()) > 0)
    sys_cond_wait(&j->ended, &j->mu, (left + 999) / 1000);
  pthread_mutex_unlock(&j->mu);
  return news;
}
