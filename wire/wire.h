// What Doe wants of the system: libcurl with real phase timings, a thread per
// request, and a wake-up byte when files change. Everything else is in Blood.
#pragma once
#include <stddef.h>
#include <stdint.h>

// sd_text keys
enum { SD_URL = 1, SD_METHOD, SD_BODY, SD_BODY_FILE, SD_USER, SD_PASS, SD_PROXY, SD_COOKIE_FILE, SD_CERT, SD_KEY, SD_SIGV4 };
// sd_num keys
enum { SD_TIMEOUT_MS = 1, SD_FOLLOW, SD_VERIFY, SD_AUTH, SD_CAP };
// sd_stat keys. DONE, TRUNCATED, STATUS and BYTES_BODY can be asked at any time, the rest is 0 until DONE.
enum { SD_STATUS = 1, SD_T_DNS, SD_T_TCP, SD_T_TLS, SD_T_SENT, SD_T_FIRST, SD_T_TOTAL, SD_BYTES_BODY, SD_BYTES_WIRE, SD_VERSION, SD_TRUNCATED, SD_ERR, SD_REFUSED, SD_STARTED, SD_DONE, SD_LEN_HEAD, SD_LEN_SENT, SD_LEN_ERR, SD_LEN_ADDR, SD_LEN_URL };
// sd_read streams. Only BODY can be read before DONE. URL is the last hop's. TAKE is the body after DONE,
// read once from front to back: what was read is given back to the system, so it is never there twice.
enum { SD_R_BODY = 1, SD_R_HEAD, SD_R_SENT, SD_R_ERR, SD_R_ADDR, SD_R_URL, SD_R_TAKE };

uint64_t sd_new(void);
void sd_free(uint64_t h);                  // also cancels; a running thread keeps its own hold
void sd_text(uint64_t h, uint32_t key, const uint8_t *p, size_t n);
void sd_num(uint64_t h, uint32_t key, int64_t v);
void sd_header(uint64_t h, const uint8_t *p, size_t n, uint32_t bound); // bound: never sent to another origin
void sd_part(uint64_t h, const uint8_t *name, size_t nn, const uint8_t *val, size_t vn, const uint8_t *mime, size_t mn, uint32_t is_file);
int32_t sd_perform(uint64_t h);            // on this thread; returns the curl code
int32_t sd_start(uint64_t h, int32_t fd);  // on its own thread; a byte goes to a copy of fd on progress and at the end
void sd_wait(uint64_t h);                  // until DONE, when it was started
void sd_cancel(uint64_t h);                // from any thread, at once
int64_t sd_stat(uint64_t h, uint32_t key);
size_t sd_read(uint64_t h, uint32_t what, uint64_t at, uint8_t *out, size_t n);

int32_t sd_keep(const uint8_t *path, size_t pn, const uint8_t *p, size_t n); // a whole private file (0600), put in place at once
int32_t sd_pipe(int32_t *rd, int32_t *wr); // both ends non-blocking; no SIGPIPE
int64_t sd_drain(int32_t fd);              // how many bytes were waiting
void sd_poke(int32_t fd);
int32_t sd_watch(const uint8_t *paths, size_t n, int32_t fd); // NUL separated folders in place of the last ones; none stops
int32_t sd_isatty(int32_t fd);
