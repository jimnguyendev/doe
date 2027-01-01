#pragma once
#include <winsock2.h>

typedef unsigned long long rlim_t;
struct rlimit { rlim_t rlim_cur, rlim_max; };
struct rusage { struct timeval ru_utime, ru_stime; };
#define RLIM_INFINITY (~0ull)
enum { RLIMIT_NOFILE, RUSAGE_SELF };
/// Windows has no such limit on sockets.
static inline int getrlimit(int what, struct rlimit *l) { (void)what; l->rlim_cur = l->rlim_max = RLIM_INFINITY; return 0; }
static inline int setrlimit(int what, const struct rlimit *l) { (void)what; (void)l; return 0; }
int getrusage(int who, struct rusage *u);
