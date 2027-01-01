#pragma once
// What wire.c uses of POSIX files. wire/windows.c has the functions. The names of the system are UTF-8,
// because Blood's manifest says so.
#include <winsock2.h>
#include <errno.h>
#include <fcntl.h>
#include <io.h>
#include <stdint.h>
#include <stdio.h>

typedef intptr_t ssize_t;
enum { R_OK = 4 };
#define O_CREAT _O_CREAT
#define O_RDWR _O_RDWR
#define O_WRONLY _O_WRONLY
#define O_CLOEXEC (_O_NOINHERIT | _O_BINARY)
// libcurl gives the numbers of Winsock.
#undef ECONNREFUSED
#define ECONNREFUSED WSAECONNREFUSED

#define access _access
#define fileno _fileno
#define getpagesize() 4096
#define isatty(fd) (_isatty(fd) != 0)
#define unlink _unlink
#define read win_read
#define write win_write
#define close win_close
#define open win_open
#define rename win_rename
#define mkstemp win_mkstemp

ssize_t win_read(int fd, void *to, size_t n);
ssize_t win_write(int fd, const void *from, size_t n);
int win_close(int fd);
int win_open(const char *path, int flags, int mode);
int win_rename(const char *from, const char *to);
int win_mkstemp(char *path);
