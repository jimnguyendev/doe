#include "sys.h"
#include <CommonCrypto/CommonDigest.h>
#include <CoreServices/CoreServices.h>
#include <compression.h>
#include <fcntl.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

__asm__(".linker_option \"-lz\"\n.linker_option \"-lcompression\"");

int64_t sys_now_us(void) { return (int64_t)(clock_gettime_nsec_np(CLOCK_UPTIME_RAW) / 1000); }

int sys_own_fd(int fd) {
  int d = fd < 0 ? -1 : fcntl(fd, F_DUPFD_CLOEXEC, 0);
  if (d >= 0) fcntl(d, F_SETNOSIGPIPE, 1);
  return d;
}

void sys_poke(int fd) { char b = 1; (void)!write(fd, &b, 1); }

int sys_pipe(int p[2]) {
  if (pipe(p)) return -1;
  for (int i = 0; i < 2; i++) { fcntl(p[i], F_SETFL, O_NONBLOCK); fcntl(p[i], F_SETFD, FD_CLOEXEC); }
  fcntl(p[1], F_SETNOSIGPIPE, 1);
  return 0;
}

void sys_thread_attr(pthread_attr_t *a) { pthread_attr_set_qos_class_np(a, QOS_CLASS_USER_INITIATED, 0); }
void sys_thread_begin(void) { pthread_setname_np("doe.wire"); }

int sys_random(void *p, size_t n) { arc4random_buf(p, n); return 0; }

void sys_cond_wait(pthread_cond_t *c, pthread_mutex_t *m, int64_t ms) {
  struct timespec t = { ms / 1000, ms % 1000 * 1000000 };
  pthread_cond_timedwait_relative_np(c, m, &t);
}

int sys_sha256(FILE *f, uint8_t out[32]) {
  uint8_t b[65536];
  CC_SHA256_CTX x;
  CC_SHA256_Init(&x);
  for (size_t n; (n = fread(b, 1, sizeof b, f)) > 0;) CC_SHA256_Update(&x, b, (CC_LONG)n);
  CC_SHA256_Final(out, &x);
  return ferror(f);
}

void *sys_br_new(void) {
  compression_stream *s = calloc(1, sizeof *s);
  if (s && compression_stream_init(s, COMPRESSION_STREAM_DECODE, COMPRESSION_BROTLI) != COMPRESSION_STATUS_OK) { free(s); s = NULL; }
  return s;
}

int sys_br(void *u, const uint8_t **in, size_t *in_n, uint8_t *out, size_t *out_room) {
  compression_stream *s = u;
  s->src_ptr = *in; s->src_size = *in_n; s->dst_ptr = out; s->dst_size = *out_room;
  compression_status r = compression_stream_process(s, 0);
  *in = s->src_ptr; *in_n = s->src_size; *out_room = s->dst_size;
  return r == COMPRESSION_STATUS_ERROR ? BR_BAD : r == COMPRESSION_STATUS_END ? BR_END : BR_MORE;
}

void sys_br_free(void *s) { compression_stream_destroy(s); free(s); }

static void changed(ConstFSEventStreamRef s, void *u, size_t n, void *paths, const FSEventStreamEventFlags *f, const FSEventStreamEventId *i) {
  (void)s; (void)n; (void)paths; (void)f; (void)i;
  sys_poke((int)(intptr_t)u);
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
  watch_fd = sys_own_fd(fd);
  if (watch_fd < 0) return -1;
  FSEventStreamContext x = { 0, (void *)(intptr_t)watch_fd, NULL, NULL, NULL };
  watching = FSEventStreamCreate(NULL, changed, &x, folders, kFSEventStreamEventIdSinceNow, 0.04, kFSEventStreamCreateFlagNoDefer | kFSEventStreamCreateFlagFileEvents);
  if (!watching) return -1;
  FSEventStreamSetDispatchQueue(watching, watch_q);
  return FSEventStreamStart(watching) ? 0 : -1;
}

int sys_watch(const uint8_t *paths, size_t n, int fd) {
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
