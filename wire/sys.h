#pragma once
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

int64_t sys_now_us(void);
int sys_own_fd(int fd);
void sys_poke(int fd);
int sys_pipe(int p[2]);
void sys_thread_attr(pthread_attr_t *a);
void sys_thread_begin(void);
int sys_random(void *p, size_t n);
void sys_cond_wait(pthread_cond_t *c, pthread_mutex_t *m, int64_t ms);
int sys_sha256(FILE *f, uint8_t out[32]);

enum { BR_MORE, BR_END, BR_BAD };
void *sys_br_new(void);
int sys_br(void *s, const uint8_t **in, size_t *in_n, uint8_t *out, size_t *out_room);
void sys_br_free(void *s);

int sys_watch(const uint8_t *paths, size_t n, int fd);
