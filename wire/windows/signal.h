#pragma once
#include_next <signal.h>

enum { SIGHUP = SIGBREAK, SA_RESETHAND = 0 };
struct sigaction { void (*sa_handler)(int); int sa_flags; };
/// Windows itself forgets a handler once it was called.
static inline int sigaction(int s, const struct sigaction *now, struct sigaction *was) { (void)was; return signal(s, now->sa_handler) == SIG_ERR ? -1 : 0; }
