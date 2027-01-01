#pragma once
enum { LOCK_EX = 2 };
/// Waits for the lock. It goes when the file is closed.
int flock(int fd, int how);
