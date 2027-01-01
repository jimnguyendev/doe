#include "sys.h"
#include <limits.h>
#include <process.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <unistd.h>

int64_t sys_now_us(void) {
  LARGE_INTEGER per_s, t;
  QueryPerformanceFrequency(&per_s);
  QueryPerformanceCounter(&t);
  return t.QuadPart / per_s.QuadPart * 1000000 + t.QuadPart % per_s.QuadPart * 1000000 / per_s.QuadPart;
}

typedef struct { void (*fn)(void); } first;
static BOOL CALLBACK once_first(PINIT_ONCE o, void *f, void **x) { (void)o; (void)x; ((first *)f)->fn(); return TRUE; }
int pthread_once(pthread_once_t *once, void (*fn)(void)) { return !InitOnceExecuteOnce(once, once_first, &(first){ fn }, NULL); }

typedef struct { void *(*fn)(void *); void *arg; } start;
static unsigned __stdcall started(void *u) {
  start s = *(start *)u;
  free(u);
  s.fn(s.arg);
  return 0;
}
int pthread_create(pthread_t *t, const pthread_attr_t *a, void *(*fn)(void *), void *arg) {
  (void)a;
  start *s = malloc(sizeof *s);
  if (!s) return ENOMEM;
  *s = (start){ fn, arg };
  HANDLE h = (HANDLE)_beginthreadex(NULL, 0, started, s, 0, NULL);
  if (!h) { int e = errno; free(s); return e; }
  CloseHandle(h);
  *t = NULL;
  return 0;
}
void sys_thread_attr(pthread_attr_t *a) { (void)a; }
void sys_thread_begin(void) { SetThreadDescription(GetCurrentThread(), L"doe.wire"); }

int sys_random(void *p, size_t n) {
  for (uint8_t *at = p; n;) {
    unsigned r;
    if (rand_s(&r)) return -1;
    size_t k = n < sizeof r ? n : sizeof r;
    memcpy(at, &r, k);
    at += k, n -= k;
  }
  return 0;
}

void sys_cond_wait(pthread_cond_t *c, pthread_mutex_t *m, int64_t ms) {
  SleepConditionVariableSRW(c, m, ms < 0 ? 0 : ms < INT_MAX ? (DWORD)ms : INT_MAX, 0);
}

// A pipe that never blocks is not to be had here, and pkg/ui cannot wait for one. Both ends of a bell are
// one number, above those of files. It counts the bytes that were written.
enum { BELL = 1 << 24, BELLS = 4096 };
static atomic_int bells, rung[BELLS];

int sys_pipe(int p[2]) {
  int i = atomic_fetch_add(&bells, 1);
  if (i >= BELLS) { atomic_fetch_sub(&bells, 1); errno = EMFILE; return -1; }
  p[0] = p[1] = BELL + i;
  return 0;
}
static atomic_int *bell(int fd) { return fd >= BELL && fd < BELL + BELLS ? &rung[fd - BELL] : NULL; }
int sys_own_fd(int fd) { return bell(fd) ? fd : -1; }
void sys_poke(int fd) { atomic_int *b = bell(fd); if (b) atomic_fetch_add(b, 1); }

static int refused(int e) { errno = e; return -1; }
static int last_error(void) {
  switch (GetLastError()) {
    case ERROR_FILE_NOT_FOUND: case ERROR_PATH_NOT_FOUND: return ENOENT;
    case ERROR_DISK_FULL: case ERROR_HANDLE_DISK_FULL: return ENOSPC;
    case ERROR_ALREADY_EXISTS: case ERROR_FILE_EXISTS: return EEXIST;
    case ERROR_NOT_ENOUGH_MEMORY: case ERROR_COMMITMENT_LIMIT: return ENOMEM;
    default: return EACCES;
  }
}

ssize_t win_read(int fd, void *to, size_t n) {
  atomic_int *b = bell(fd);
  if (!b) return _read(fd, to, n > INT_MAX ? INT_MAX : (unsigned)n);
  int all = atomic_load(b), some;
  do some = all < (int)n ? all : (int)n; while (!atomic_compare_exchange_weak(b, &all, all - some));
  return some ? some : refused(EAGAIN);
}
ssize_t win_write(int fd, const void *from, size_t n) { return _write(fd, from, n > INT_MAX ? INT_MAX : (unsigned)n); }
int win_close(int fd) { return bell(fd) ? 0 : _close(fd); }
int win_open(const char *path, int flags, int mode) { (void)mode; return _open(path, flags, _S_IREAD | _S_IWRITE); }

// A scanner or another Doe can have the file open for a moment.
int win_rename(const char *from, const char *to) {
  for (int i = 0; !MoveFileExA(from, to, MOVEFILE_REPLACE_EXISTING); i++) {
    DWORD e = GetLastError();
    if (i == 20 || (e != ERROR_SHARING_VIOLATION && e != ERROR_ACCESS_DENIED)) return refused(last_error());
    Sleep(10);
  }
  return 0;
}

int win_mkstemp(char *path) {
  size_t n = strlen(path);
  for (int i = 0; i < 100; i++) {
    unsigned r;
    if (rand_s(&r)) return refused(EIO);
    for (int k = 0; k < 6; k++, r /= 32) path[n - 6 + (size_t)k] = "abcdefghijklmnopqrstuvwxyz012345"[r % 32];
    int fd = _open(path, _O_CREAT | _O_EXCL | _O_RDWR | _O_BINARY | _O_NOINHERIT, _S_IREAD | _S_IWRITE);
    if (fd >= 0 || errno != EEXIST) return fd;
  }
  return -1;
}

int flock(int fd, int how) {
  (void)how;
  return LockFileEx((HANDLE)_get_osfhandle(fd), LOCKFILE_EXCLUSIVE_LOCK, 0, 1, 0, &(OVERLAPPED){ 0 }) ? 0 : refused(last_error());
}

void *mmap(void *at, size_t n, int prot, int flags, int fd, long long from) {
  (void)at; (void)prot; (void)flags; (void)fd; (void)from;
  void *p = VirtualAlloc(NULL, n, MEM_RESERVE, PAGE_READWRITE);
  return p ? p : MAP_FAILED;
}

enum : size_t { STEP = 1 << 20 };
int win_commit(void *at, size_t had, size_t n) {
  size_t from = (had + STEP - 1) / STEP * STEP;
  if (n <= from) return 1;
  MEMORY_BASIC_INFORMATION m;
  if (!VirtualQuery((uint8_t *)at + from, &m, sizeof m)) return 0;
  size_t to = (n + STEP - 1) / STEP * STEP, room = from + m.RegionSize;
  return VirtualAlloc((uint8_t *)at + from, (to < room ? to : room) - from, MEM_COMMIT, PAGE_READWRITE) != NULL;
}

int munmap(void *at, size_t n) {
  MEMORY_BASIC_INFORMATION m, next;
  if (!VirtualQuery(at, &m, sizeof m)) return -1;
  int last = !VirtualQuery((uint8_t *)at + n, &next, sizeof next) || next.AllocationBase != m.AllocationBase;
  return !(last ? VirtualFree(m.AllocationBase, 0, MEM_RELEASE) : VirtualFree(at, n, MEM_DECOMMIT));
}

static struct timeval span(FILETIME t) {
  uint64_t us = ((uint64_t)t.dwHighDateTime << 32 | t.dwLowDateTime) / 10;
  return (struct timeval){ (long)(us / 1000000), (long)(us % 1000000) };
}
int getrusage(int who, struct rusage *u) {
  (void)who;
  FILETIME made, ended, kernel, user;
  if (!GetProcessTimes(GetCurrentProcess(), &made, &ended, &kernel, &user)) return -1;
  *u = (struct rusage){ span(user), span(kernel) };
  return 0;
}


enum { REST_MS = 40, AGAIN_MS = 1000, ROOTS = 16 };
static const DWORD NAMES = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_DIR_NAME;
static const DWORD CHANGES = NAMES | FILE_NOTIFY_CHANGE_SIZE | FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_CREATION;

typedef struct {
  wchar_t *path;
  HANDLE dir;
  OVERLAPPED io;
  int whole; // 0: the folder is not there, and the nearest one above it is watched
  _Alignas(8) uint8_t news[32768];
} root;

typedef struct { HANDLE stop, thread; root roots[ROOTS]; int root_n, fd; } watcher;

static void let_go(root *r) {
  if (!r->dir) return;
  DWORD n;
  CancelIoEx(r->dir, &r->io);
  GetOverlappedResult(r->dir, &r->io, &n, TRUE);
  CloseHandle(r->dir);
  r->dir = NULL;
}

static int ask(root *r) {
  ResetEvent(r->io.hEvent);
  if (ReadDirectoryChangesW(r->dir, r->news, sizeof r->news, r->whole, r->whole ? CHANGES : NAMES, NULL, &r->io, NULL)) return 1;
  CloseHandle(r->dir);
  r->dir = NULL;
  return 0;
}

static HANDLE folder(const wchar_t *path) {
  HANDLE h = CreateFileW(path, FILE_LIST_DIRECTORY, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OVERLAPPED, NULL);
  return h == INVALID_HANDLE_VALUE ? NULL : h;
}

static int begin(root *r) {
  let_go(r);
  wchar_t *up = _wcsdup(r->path);
  if (!up) return 0;
  r->whole = (r->dir = folder(up)) != NULL;
  for (wchar_t *cut; !r->dir && (cut = wcsrchr(up, L'\\'));) {
    int drive = cut > up && cut[-1] == L':';
    cut[drive] = 0;
    r->dir = folder(up);
    if (drive) break;
  }
  free(up);
  return r->dir && ask(r);
}

static unsigned __stdcall watching(void *u) {
  watcher *w = u;
  HANDLE all[ROOTS + 1] = { w->stop };
  SetThreadDescription(GetCurrentThread(), L"doe.watch");
  for (int i = 0; i < w->root_n; i++) all[i + 1] = w->roots[i].io.hEvent;
  for (;;) {
    int lost = 0;
    for (int i = 0; i < w->root_n; i++) lost |= !w->roots[i].dir;
    DWORD got = WaitForMultipleObjects((DWORD)w->root_n + 1, all, FALSE, lost ? AGAIN_MS : INFINITE);
    if (got == WAIT_OBJECT_0 || got == WAIT_FAILED) break;
    int tell = 0;
    for (int i = 0; i < w->root_n; i++) {
      root *r = &w->roots[i];
      if (!r->dir) { if (begin(r) && r->whole) tell = 1; continue; }
      if (WaitForSingleObject(r->io.hEvent, 0) != WAIT_OBJECT_0) continue;
      DWORD n;
      int fine = GetOverlappedResult(r->dir, &r->io, &n, FALSE), was = r->whole;
      if (fine && was) { ask(r); tell = 1; continue; }
      begin(r);
      if (was || r->whole) tell = 1;
    }
    if (tell) {
      sys_poke(w->fd);
      if (WaitForSingleObject(w->stop, REST_MS) == WAIT_OBJECT_0) break;
    }
  }
  return 0;
}

static void end(watcher *w) {
  for (int i = 0; i < w->root_n; i++) {
    let_go(&w->roots[i]);
    if (w->roots[i].io.hEvent) CloseHandle(w->roots[i].io.hEvent);
    free(w->roots[i].path);
  }
  if (w->stop) CloseHandle(w->stop);
  free(w);
}

static wchar_t *wide(const uint8_t *p, int n) {
  int k = MultiByteToWideChar(CP_UTF8, 0, (const char *)p, n, NULL, 0);
  wchar_t *s = malloc(((size_t)k + 1) * sizeof *s);
  if (!s) return NULL;
  MultiByteToWideChar(CP_UTF8, 0, (const char *)p, n, s, k);
  while (k > 1 && (s[k - 1] == L'/' || s[k - 1] == L'\\')) k--;
  s[k] = 0;
  for (wchar_t *c = s; *c; c++) if (*c == L'/') *c = L'\\';
  return s;
}

static watcher *current;
static SRWLOCK watch_mu = SRWLOCK_INIT;

static int rewatch(const uint8_t *paths, size_t n, int fd) {
  if (current) {
    SetEvent(current->stop);
    WaitForSingleObject(current->thread, INFINITE);
    CloseHandle(current->thread);
    end(current);
    current = NULL;
  }
  watcher *w = calloc(1, sizeof *w);
  if (!w) return -1;
  w->fd = fd;
  int bad = 0;
  for (size_t i = 0, from = 0; i <= n; i++)
    if (i == n || !paths[i]) {
      if (i > from && w->root_n < ROOTS) {
        root *r = &w->roots[w->root_n++];
        r->path = wide(paths + from, (int)(i - from));
        r->io.hEvent = CreateEventW(NULL, TRUE, FALSE, NULL);
        if (!r->path || !r->io.hEvent || !begin(r)) bad = 1;
      }
      from = i + 1;
    }
  if (!bad && !w->root_n) { end(w); return 0; }
  w->stop = CreateEventW(NULL, TRUE, FALSE, NULL);
  if (bad || !w->stop || sys_own_fd(fd) < 0 || !(w->thread = (HANDLE)_beginthreadex(NULL, 0, watching, w, 0, NULL))) { end(w); return -1; }
  current = w;
  return 0;
}

int sys_watch(const uint8_t *paths, size_t n, int fd) {
  AcquireSRWLockExclusive(&watch_mu);
  int r = rewatch(paths, n, fd);
  ReleaseSRWLockExclusive(&watch_mu);
  return r;
}
