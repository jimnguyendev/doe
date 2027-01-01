#include "sys.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

int64_t sys_now_us(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000000ll + t.tv_nsec / 1000;
}

int sys_own_fd(int fd) { return fd < 0 ? -1 : fcntl(fd, F_DUPFD_CLOEXEC, 0); }

// Linux has no way to mark a pipe as one that never raises SIGPIPE, so it is held back and taken away.
void sys_poke(int fd) {
  sigset_t pipe_only, before, waiting;
  sigemptyset(&pipe_only);
  sigaddset(&pipe_only, SIGPIPE);
  sigpending(&waiting);
  pthread_sigmask(SIG_BLOCK, &pipe_only, &before);
  char b = 1;
  if (write(fd, &b, 1) < 0 && errno == EPIPE && !sigismember(&waiting, SIGPIPE)) sigtimedwait(&pipe_only, NULL, &(struct timespec){ 0 });
  pthread_sigmask(SIG_SETMASK, &before, NULL);
}

int sys_pipe(int p[2]) { return pipe2(p, O_NONBLOCK | O_CLOEXEC); }

void sys_thread_attr(pthread_attr_t *a) { (void)a; }

void sys_thread_begin(void) {
  sigset_t s;
  sigemptyset(&s);
  sigaddset(&s, SIGPIPE); // libcurl leaves it to us, as it was told not to touch signals
  pthread_sigmask(SIG_BLOCK, &s, NULL);
  pthread_setname_np(pthread_self(), "doe.wire");
}

// ---- hearing when files change

enum { REST_MS = 40 };
static const uint32_t CHANGES = IN_CREATE | IN_DELETE | IN_MOVED_FROM | IN_MOVED_TO | IN_MODIFY | IN_CLOSE_WRITE | IN_ATTRIB | IN_DELETE_SELF | IN_MOVE_SELF | IN_ONLYDIR;

// A root that is not there yet is waited for: `next` has to appear in the folder with watch `number`.
typedef struct { char *path, *next; int number; } root;

typedef struct {
  int in, fd, stop[2];
  root *roots;
  char **names; // the folder behind each watch number
  int root_n, name_n;
  atomic_int ending;
  pthread_t thread;
} watcher;

static char *joined(const char *dir, const char *name) {
  size_t a = strlen(dir), b = strlen(name);
  char *s = malloc(a + b + 2);
  if (s) { memcpy(s, dir, a); s[a] = '/'; memcpy(s + a + 1, name, b + 1); }
  return s;
}

// Remembers which folder a watch is on. The number is small and never used twice.
static int named(watcher *w, int number, const char *path) {
  if (number >= w->name_n) {
    int n = number * 2 + 64;
    char **to = realloc(w->names, (size_t)n * sizeof *to);
    if (!to) return -1;
    memset(to + w->name_n, 0, (size_t)(n - w->name_n) * sizeof *to);
    w->names = to; w->name_n = n;
  }
  free(w->names[number]);
  return (w->names[number] = strdup(path)) ? 0 : -1;
}

// Watches a folder and all that are in it. -1 when the system has no room for more; a folder that is
// gone or closed to this user is no reason to give up on the others.
static int add_tree(watcher *w, const char *path, uint32_t more) {
  if (atomic_load(&w->ending)) return 0;
  int number = inotify_add_watch(w->in, path, CHANGES | more);
  if (number < 0) return errno == ENOSPC || errno == ENOMEM ? -1 : 0;
  if (named(w, number, path)) return -1;
  DIR *d = opendir(path);
  if (!d) return 0;
  int bad = 0;
  for (struct dirent *e; !bad && (e = readdir(d));) {
    if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..") || (e->d_type != DT_DIR && e->d_type != DT_UNKNOWN)) continue;
    char *below = joined(path, e->d_name);
    bad = below ? add_tree(w, below, IN_DONT_FOLLOW) : -1;
    free(below);
  }
  closedir(d);
  return bad;
}

static int add_root(watcher *w, root *r) {
  struct stat st;
  free(r->next);
  r->next = NULL;
  if (!stat(r->path, &st) && S_ISDIR(st.st_mode)) return add_tree(w, r->path, 0);
  char *up = strdup(r->path);
  for (char *cut; up && (cut = strrchr(up, '/'));) {
    *cut = 0;
    r->number = inotify_add_watch(w->in, cut == up ? "/" : up, IN_CREATE | IN_MOVED_TO | IN_DELETE_SELF | IN_MOVE_SELF | IN_ONLYDIR | IN_MASK_ADD);
    if (r->number >= 0) { r->next = strdup(cut + 1); break; }
  }
  free(up);
  return r->next ? 0 : -1;
}

static void forget_names(watcher *w) {
  for (int i = 0; i < w->name_n; i++) free(w->names[i]);
  free(w->names);
  w->names = NULL; w->name_n = 0;
}

// Begins anew from the roots, for when folders moved or the system lost count.
static int begin(watcher *w) {
  if (w->in >= 0) close(w->in);
  forget_names(w);
  w->in = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
  if (w->in < 0) return -1;
  for (int i = 0; i < w->root_n; i++) if (add_root(w, &w->roots[i])) return -1;
  return 0;
}

// Whether this event brings or takes away a root, or a folder on the way to one.
static int moves_root(const watcher *w, const struct inotify_event *e, const char *dir) {
  int gone = (e->mask & (IN_DELETE_SELF | IN_MOVE_SELF)) != 0;
  for (int i = 0; i < w->root_n; i++) {
    const root *r = &w->roots[i];
    if (r->next ? r->number == e->wd && (gone || (e->len && !strcmp(e->name, r->next))) : gone && dir && !strcmp(dir, r->path)) return 1;
  }
  return 0;
}

// Reads what happened. 1 when there is something to tell.
static int take_events(watcher *w) {
  _Alignas(struct inotify_event) char b[65536];
  int tell = 0, again = 0;
  for (ssize_t n; (n = read(w->in, b, sizeof b)) > 0;)
    for (char *p = b; p < b + n;) {
      struct inotify_event *e = (struct inotify_event *)p;
      p += sizeof *e + e->len;
      const char *dir = e->wd > 0 && e->wd < w->name_n ? w->names[e->wd] : NULL;
      if (dir && !(e->mask & IN_IGNORED)) tell = 1;
      if (e->mask & IN_Q_OVERFLOW || (dir && e->mask & IN_MOVE_SELF) || moves_root(w, e, dir)) again = 1;
      if (again || !dir || !(e->mask & IN_ISDIR) || !(e->mask & (IN_CREATE | IN_MOVED_TO))) continue;
      char *below = joined(dir, e->name);
      if (below) add_tree(w, below, IN_DONT_FOLLOW);
      free(below);
    }
  if (!again && w->in >= 0) return tell;
  begin(w);
  return 1;
}

static void *watching(void *u) {
  watcher *w = u;
  sys_thread_begin();
  pthread_setname_np(pthread_self(), "doe.watch");
  struct pollfd p[2] = { { .fd = w->stop[0], .events = POLLIN }, { .fd = w->in, .events = POLLIN } };
  while (!atomic_load(&w->ending)) {
    p[1].fd = w->in;
    if (poll(p, 2, w->in < 0 ? 1000 : -1) < 0 && errno != EINTR) break;
    if (take_events(w)) {
      sys_poke(w->fd);
      poll(p, 1, REST_MS); // what comes in the meantime is told in one byte
    }
  }
  return NULL;
}

static void end(watcher *w) {
  if (w->in >= 0) close(w->in);
  if (w->fd >= 0) close(w->fd);
  if (w->stop[0] >= 0) { close(w->stop[0]); close(w->stop[1]); }
  for (int i = 0; i < w->root_n; i++) { free(w->roots[i].path); free(w->roots[i].next); }
  free(w->roots);
  forget_names(w);
  free(w);
}

static watcher *current;
static pthread_mutex_t watch_mu = PTHREAD_MUTEX_INITIALIZER;

static int rewatch(const uint8_t *paths, size_t n, int fd) {
  if (current) {
    atomic_store(&current->ending, 1);
    sys_poke(current->stop[1]);
    pthread_join(current->thread, NULL);
    end(current);
    current = NULL;
  }
  watcher *w = calloc(1, sizeof *w);
  if (!w) return -1;
  w->in = w->fd = w->stop[0] = w->stop[1] = -1;
  w->roots = calloc(n + 1, sizeof *w->roots);
  for (size_t i = 0, from = 0; w->roots && i <= n; i++)
    if (i == n || !paths[i]) {
      size_t to = i;
      while (to > from + 1 && paths[to - 1] == '/') to--;
      if (to > from && (w->roots[w->root_n].path = strndup((const char *)paths + from, to - from))) w->root_n++;
      from = i + 1;
    }
  if (w->roots && !w->root_n) { end(w); return 0; }
  w->fd = sys_own_fd(fd);
  if (!w->roots || w->fd < 0 || sys_pipe(w->stop) || begin(w) || pthread_create(&w->thread, NULL, watching, w)) { end(w); return -1; }
  current = w;
  return 0;
}

int sys_watch(const uint8_t *paths, size_t n, int fd) {
  pthread_mutex_lock(&watch_mu);
  int r = rewatch(paths, n, fd);
  pthread_mutex_unlock(&watch_mu);
  return r;
}
