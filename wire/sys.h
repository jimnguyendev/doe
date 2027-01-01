// What each system does its own way. mac.c and linux.c both have all of it.
#pragma once
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

int64_t sys_now_us(void);              // only ever goes forward
int sys_own_fd(int fd);                // a copy, so a number the caller closed and reused is never written to; -1 for none
void sys_poke(int fd);                 // writes a byte; a reader that is gone is no reason to die
int sys_pipe(int p[2]);                // both ends non-blocking and closed in children
void sys_thread_attr(pthread_attr_t *a);
void sys_thread_begin(void);           // first thing on a new thread
int sys_sha256(FILE *f, uint8_t out[32]); // from here to the end; 0 when it was read whole

enum { BR_MORE, BR_END, BR_BAD };
void *sys_br_new(void);
int sys_br(void *s, const uint8_t **in, size_t *in_n, uint8_t *out, size_t *out_room);
void sys_br_free(void *s);

int sys_watch(const uint8_t *paths, size_t n, int fd); // as sd_watch
