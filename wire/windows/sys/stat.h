#pragma once
#include_next <sys/stat.h>
#define stat _stat64
#define fstat _fstat64
#define S_ISREG(m) (((m) & _S_IFMT) == _S_IFREG)
#define S_ISDIR(m) (((m) & _S_IFMT) == _S_IFDIR)
