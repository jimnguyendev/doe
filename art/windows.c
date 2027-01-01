#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

static uint64_t put(const wchar_t *from, uint8_t *out, size_t room) {
    char text[4096];
    int n = WideCharToMultiByte(CP_UTF8, 0, from, -1, text, sizeof text, NULL, NULL) - 1;
    if (n <= 0 || (size_t)n > room) return 0;
    for (int i = 0; i < n; i++) out[i] = text[i] == '\\' ? '/' : (uint8_t)text[i];
    return (uint64_t)n;
}

static bool wide(const uint8_t *from, size_t n, wchar_t *out, int room) {
    int got = n && n < 32768 ? MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)from, (int)n, out, room - 1) : 0;
    out[got] = 0;
    return got > 0 && !wcschr(out, L'"') && wcslen(out) == (size_t)got;
}

uint64_t doe_art_language(uint8_t *out, size_t room) {
    wchar_t all[512];
    ULONG count = 0, size = sizeof all / sizeof *all;
    if (!GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &count, all, &size) || !count) return 0;
    return put(all, out, room);
}

uint64_t doe_art_tool(uint8_t *out, size_t room) {
    wchar_t at[2048];
    DWORD n = GetModuleFileNameW(NULL, at, sizeof at / sizeof *at);
    wchar_t *cut = n && n < sizeof at / sizeof *at - 8 ? wcsrchr(at, L'\\') : NULL;
    if (!cut) return 0;
    wcscpy(cut, L"\\doe.exe");
    DWORD kind = GetFileAttributesW(at);
    return kind == INVALID_FILE_ATTRIBUTES || kind & FILE_ATTRIBUTE_DIRECTORY ? 0 : put(at, out, room);
}

typedef struct { uint8_t *out; size_t n, room; bool fixed; } Names;

static int CALLBACK name_font(const LOGFONTW *f, const TEXTMETRICW *m, DWORD kind, LPARAM to) {
    (void)m; (void)kind;
    Names *all = (Names *)to;
    if (f->lfFaceName[0] == L'@' || (all->fixed && (f->lfPitchAndFamily & 3) != FIXED_PITCH)) return 1;
    uint64_t n = all->room - all->n > 1 ? put(f->lfFaceName, all->out + all->n, all->room - all->n - 1) : 0;
    if (!n) return 1;
    all->n += n;
    all->out[all->n++] = '\n';
    return 1;
}

uint64_t doe_art_fonts(uint8_t fixed, uint8_t *out, size_t room) {
    Names all = {out, 0, room, fixed != 0};
    LOGFONTW any = {.lfCharSet = ANSI_CHARSET};
    HDC dc = GetDC(NULL);
    if (!dc) return 0;
    EnumFontFamiliesExW(dc, &any, name_font, (LPARAM)&all, 0);
    ReleaseDC(NULL, dc);
    return all.n;
}

// A file that Windows knows no editor for opens in Notepad.
int32_t doe_art_open(const uint8_t *path, size_t n, uint8_t as_text) {
    static wchar_t at[32768], quoted[32768 + 2];
    if (!wide(path, n, at, 32768)) return 0;
    for (wchar_t *c = at; *c; c++) if (*c == L'/') *c = L'\\';
    if (!as_text) return (INT_PTR)ShellExecuteW(NULL, L"open", at, NULL, NULL, SW_SHOWNORMAL) > 32;
    swprintf(quoted, sizeof quoted / sizeof *quoted, L"\"%ls\"", at);
    return (INT_PTR)ShellExecuteW(NULL, L"open", L"notepad.exe", quoted, NULL, SW_SHOWNORMAL) > 32;
}

void doe_art_menu(const uint8_t *spec, size_t n, int fd) { (void)spec; (void)n; (void)fd; }
void doe_art_menu_on(const uint8_t *on, size_t n) { (void)on; (void)n; }
int32_t doe_art_menu_next(void) { return -1; }
void doe_art_han(const uint8_t *language, size_t n) { (void)language; (void)n; }
