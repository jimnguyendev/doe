#pragma once
#include <stddef.h>
#include <stdint.h>

enum { SD_URL = 1, SD_METHOD, SD_BODY, SD_BODY_FILE, SD_USER, SD_PASS, SD_PROXY, SD_COOKIE_FILE, SD_CERT, SD_KEY, SD_SIGV4 };
enum { SD_TIMEOUT_MS = 1, SD_FOLLOW, SD_VERIFY, SD_AUTH, SD_CAP };
enum { SD_STATUS = 1, SD_T_DNS, SD_T_TCP, SD_T_TLS, SD_T_SENT, SD_T_FIRST, SD_T_TOTAL, SD_BYTES_BODY, SD_BYTES_WIRE, SD_VERSION, SD_TRUNCATED, SD_ERR, SD_REFUSED, SD_STARTED, SD_DONE, SD_LEN_HEAD, SD_LEN_SENT, SD_LEN_ERR, SD_LEN_ADDR, SD_LEN_URL };
enum { SD_R_BODY = 1, SD_R_HEAD, SD_R_SENT, SD_R_ERR, SD_R_ADDR, SD_R_URL, SD_R_TAKE };

uint64_t sd_new(void);
void sd_free(uint64_t h);
void sd_text(uint64_t h, uint32_t key, const uint8_t *p, size_t n);
void sd_num(uint64_t h, uint32_t key, int64_t v);
void sd_header(uint64_t h, const uint8_t *p, size_t n, uint32_t bound);
void sd_part(uint64_t h, const uint8_t *name, size_t nn, const uint8_t *val, size_t vn, const uint8_t *mime, size_t mn, uint32_t is_file);
int32_t sd_perform(uint64_t h);
int32_t sd_start(uint64_t h, int32_t fd);
void sd_wait(uint64_t h);
void sd_cancel(uint64_t h);

uint64_t sd_crowd_new(uint32_t users);
void sd_crowd_free(uint64_t g);
void sd_crowd_send(uint64_t g, uint64_t h, uint32_t user, uint32_t with_cookies);
int32_t sd_crowd_take(uint64_t g, int32_t ms);
int32_t sd_stop_asked(int32_t listen);
int64_t sd_cpu_us(void);

int64_t sd_stat(uint64_t h, uint32_t key);
size_t sd_read(uint64_t h, uint32_t what, uint64_t at, uint8_t *out, size_t n);

int32_t sd_keep(const uint8_t *path, size_t pn, const uint8_t *p, size_t n);
int32_t sd_pipe(int32_t *rd, int32_t *wr);
int64_t sd_drain(int32_t fd);
void sd_poke(int32_t fd);
int32_t sd_watch(const uint8_t *paths, size_t n, int32_t fd);
int32_t sd_isatty(int32_t fd);
