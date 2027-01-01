#pragma once
#include <stddef.h>

enum { PROT_READ = 1, PROT_WRITE = 2, MAP_PRIVATE = 2, MAP_ANON = 4, MAP_NORESERVE = 8 };
#define MAP_FAILED ((void *)-1)
/// Only sets addresses aside. `win_commit` makes the first `n` bytes of them usable.
void *mmap(void *at, size_t n, int prot, int flags, int fd, long long from);
int win_commit(void *at, size_t had, size_t n);
/// From the front on. The addresses are free again once the last byte is given back.
int munmap(void *at, size_t n);
