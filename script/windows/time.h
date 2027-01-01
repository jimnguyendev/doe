#pragma once
#include_next <time.h>

enum { CLOCK_MONOTONIC = 1 };
/// `clock` tells the time since the program started here, not what it used of the processor.
static inline int clock_gettime(int which, struct timespec *t) {
  (void)which;
  clock_t now = clock();
  t->tv_sec = now / CLOCKS_PER_SEC;
  t->tv_nsec = now % CLOCKS_PER_SEC * (1000000000 / CLOCKS_PER_SEC);
  return 0;
}
