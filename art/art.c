#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>
#include <mach-o/dyld.h>
#else
#define _GNU_SOURCE
#endif
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#ifndef _WIN32
#include <unistd.h>
#endif

static const uint8_t SILVER_DOE[] = {
#embed "silver-doe.jpg"
};
static const uint8_t SILVER_DOE_TOP[] = {
#embed "silver-doe-top.jpg"
};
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

static const uint8_t DOE_ICON[] = {
#embed "doe-icon.png"
};

static const uint8_t VI[] = {
#embed "words/vi.toml"
};

static const uint8_t ZH[] = {
#embed "words/zh.toml"
};

static const struct { const char *name; const uint8_t *at; size_t size; } SHELF[] = {
    {"silver-doe.jpg", SILVER_DOE, sizeof SILVER_DOE},
    {"silver-doe-top.jpg", SILVER_DOE_TOP, sizeof SILVER_DOE_TOP},
    {"tu-tien.jpg", TU_TIEN, sizeof TU_TIEN},
    {"tien-canh.jpg", TIEN_CANH, sizeof TIEN_CANH},
    {"tu-tien-top.jpg", TU_TIEN_TOP, sizeof TU_TIEN_TOP},
    {"tien-canh-top.jpg", TIEN_CANH_TOP, sizeof TIEN_CANH_TOP},
    {"sakura-top.jpg", SAKURA_TOP, sizeof SAKURA_TOP},
    {"dusk.jpg", DUSK, sizeof DUSK},
    {"sakura.jpg", SAKURA, sizeof SAKURA},
    {"doe-icon.png", DOE_ICON, sizeof DOE_ICON},
    {"vi.toml", VI, sizeof VI},
    {"zh.toml", ZH, sizeof ZH},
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
// Asked once: doe_art_han puts another language in front of the list.
uint64_t doe_art_language(uint8_t *out, size_t room) {
    static char name[64];
    static int asked;
    if (!asked) {
        CFArrayRef all = CFLocaleCopyPreferredLanguages();
        if (all && CFArrayGetCount(all) > 0 && !CFStringGetCString(CFArrayGetValueAtIndex(all, 0), name, sizeof name, kCFStringEncodingUTF8)) name[0] = 0;
        if (all) CFRelease(all);
        asked = 1;
    }
    size_t n = strlen(name);
    if (n > room) return 0;
    memcpy(out, name, n);
    return n;
}

uint64_t doe_art_tool(uint8_t *out, size_t room) {
    char at[1024], real[PATH_MAX];
    uint32_t size = sizeof at;
    if (_NSGetExecutablePath(at, &size) != 0 || !realpath(at, real)) return 0;
    char *cut = strstr(real, "/Contents/MacOS/");
    if (!cut) return 0;
    strcpy(cut, "/Contents/Resources/doe");
    size_t n = strlen(real);
    if (n > room || access(real, X_OK) != 0) return 0;
    memcpy(out, real, n);
    return n;
}
#elif !defined(_WIN32)
// The order POSIX gives these variables.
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

uint64_t doe_art_tool(uint8_t *out, size_t room) {
    char real[PATH_MAX];
    ssize_t got = readlink("/proc/self/exe", real, sizeof real - 1);
    if (got <= 0) return 0;
    real[got] = 0;
    char *cut = strrchr(real, '/');
    if (!cut || (size_t)(cut - real) + sizeof "/doe" > sizeof real) return 0;
    strcpy(cut, "/doe");
    size_t n = strlen(real);
    if (n > room || access(real, X_OK) != 0) return 0;
    memcpy(out, real, n);
    return n;
}

void doe_art_menu(const uint8_t *spec, size_t n, int fd) { (void)spec; (void)n; (void)fd; }
void doe_art_menu_on(const uint8_t *on, size_t n) { (void)on; (void)n; }
int32_t doe_art_menu_next(void) { return -1; }
void doe_art_han(const uint8_t *language, size_t n) { (void)language; (void)n; }
uint64_t doe_art_fonts(uint8_t fixed, uint8_t *out, size_t room) { (void)fixed; (void)out; (void)room; return 0; }
#endif

#ifndef _WIN32
int32_t doe_art_open(const uint8_t *path, size_t n, uint8_t as_text) { (void)path; (void)n; (void)as_text; return 0; }
#endif
