// Pictures compiled into the program, so that a theme works wherever the app is put.
#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>
#endif
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static const uint8_t TU_TIEN[] = {
#embed "tu-tien.jpg"
};
static const uint8_t TIEN_CANH[] = {
#embed "tien-canh.jpg"
};
static const uint8_t SAKURA[] = {
#embed "sakura.jpg"
};

static const uint8_t TU_TIEN_TOP[] = {
#embed "tu-tien-top.jpg"
};
static const uint8_t TIEN_CANH_TOP[] = {
#embed "tien-canh-top.jpg"
};
static const uint8_t SAKURA_TOP[] = {
#embed "sakura-top.jpg"
};
static const uint8_t DUSK[] = {
#embed "dusk.jpg"
};

static const uint8_t VI[] = {
#embed "words/vi.toml"
};

static const struct { const char *name; const uint8_t *at; size_t size; } SHELF[] = {
    {"tu-tien.jpg", TU_TIEN, sizeof TU_TIEN},
    {"tien-canh.jpg", TIEN_CANH, sizeof TIEN_CANH},
    {"tu-tien-top.jpg", TU_TIEN_TOP, sizeof TU_TIEN_TOP},
    {"tien-canh-top.jpg", TIEN_CANH_TOP, sizeof TIEN_CANH_TOP},
    {"sakura-top.jpg", SAKURA_TOP, sizeof SAKURA_TOP},
    {"dusk.jpg", DUSK, sizeof DUSK},
    {"sakura.jpg", SAKURA, sizeof SAKURA},
    {"vi.toml", VI, sizeof VI},
};

static int find(const uint8_t *name, size_t n) {
    for (size_t i = 0; i < sizeof SHELF / sizeof *SHELF; i++)
        if (strlen(SHELF[i].name) == n && memcmp(SHELF[i].name, name, n) == 0) return (int)i;
    return -1;
}

uint64_t doe_art_size(const uint8_t *name, size_t n) {
    int i = find(name, n);
    return i < 0 ? 0 : SHELF[i].size;
}

void doe_art_read(const uint8_t *name, size_t n, uint8_t *out, size_t room) {
    int i = find(name, n);
    if (i >= 0) memcpy(out, SHELF[i].at, room < SHELF[i].size ? room : SHELF[i].size);
}

#ifdef __APPLE__
// The first of the languages chosen in System Settings, such as "vi-VN". 0 when it does not fit.
uint64_t doe_art_language(uint8_t *out, size_t room) {
    CFArrayRef all = CFLocaleCopyPreferredLanguages();
    uint64_t n = 0;
    if (all && CFArrayGetCount(all) > 0) {
        char name[64];
        CFStringRef first = CFArrayGetValueAtIndex(all, 0);
        if (CFStringGetCString(first, name, sizeof name, kCFStringEncodingUTF8) && strlen(name) <= room) {
            n = strlen(name);
            memcpy(out, name, n);
        }
    }
    if (all) CFRelease(all);
    return n;
}
#else
// The language of the messages, "vi-VN" for "vi_VN.UTF-8", by the order POSIX gives its variables.
uint64_t doe_art_language(uint8_t *out, size_t room) {
    const char *const names[] = {"LC_ALL", "LC_MESSAGES", "LANG"};
    const char *set = "";
    for (size_t i = 0; i < sizeof names / sizeof *names && !*set; i++) {
        const char *v = getenv(names[i]);
        if (v) set = v;
    }
    size_t n = strcspn(set, ".@");
    if (n > room) return 0;
    for (size_t i = 0; i < n; i++) out[i] = set[i] == '_' ? '-' : (uint8_t)set[i];
    return n;
}
#endif
