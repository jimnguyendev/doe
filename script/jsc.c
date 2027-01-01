#include <JavaScriptCore/JavaScriptCore.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Exported by the framework, declared only in its private header.
typedef bool (*should_end)(JSContextRef, void *);
extern void JSContextGroupSetExecutionTimeLimit(JSContextGroupRef, double, should_end, void *);

static const uint8_t PM[] = {
#embed "pm.js"
, 0 };

// A group holds the compiled code, so the next script starts in a fifth of the time. Each script
// has its own globals all the same.
static _Atomic(JSContextGroupRef) spare;
enum : uint64_t { LARGE = 1u << 20 };

typedef struct {
    JSContextGroupRef group;
    JSGlobalContextRef js;
    bool spent;
    char *out;
    size_t out_len;
} run;

static JSStringRef text_of(const uint8_t *p, uint64_t n) {
    CFStringRef s = CFStringCreateWithBytes(NULL, n ? p : (const uint8_t *)"", (CFIndex)n, kCFStringEncodingUTF8, false);
    if (!s) return JSStringCreateWithUTF8CString("");
    JSStringRef js = JSStringCreateWithCFString(s);
    CFRelease(s);
    return js;
}

static bool ended(JSContextRef js, void *data) {
    (void)js, (void)data;
    return true;
}

static void keep(run *r, JSValueRef value) {
    free(r->out);
    r->out = NULL;
    r->out_len = 0;
    JSStringRef s = value ? JSValueToStringCopy(r->js, value, NULL) : NULL;
    if (!s) return;
    size_t room = JSStringGetMaximumUTF8CStringSize(s);
    r->out = malloc(room);
    if (r->out) {
        size_t wrote = JSStringGetUTF8CString(s, r->out, room);
        r->out_len = wrote ? wrote - 1 : 0;
    }
    JSStringRelease(s);
}

static void keep_error(run *r, JSValueRef error) {
    JSStringRef f = JSStringCreateWithUTF8CString("(function (e) { var l = e && e.line; return (e && e.name ? e.name + ': ' + e.message : String(e)) + (l ? ' (line ' + l + ')' : '') })");
    JSValueRef fn = JSEvaluateScript(r->js, f, NULL, NULL, 0, NULL);
    JSStringRelease(f);
    JSValueRef said = fn && JSValueIsObject(r->js, fn) ? JSObjectCallAsFunction(r->js, JSValueToObject(r->js, fn, NULL), NULL, 1, &error, NULL) : NULL;
    keep(r, said);
}

uint64_t sj_open(double limit_s) {
    run *r = calloc(1, sizeof *r);
    if (!r) return 0;
    r->group = atomic_exchange(&spare, NULL);
    if (!r->group) r->group = JSContextGroupCreate();
    JSContextGroupSetExecutionTimeLimit(r->group, limit_s, ended, NULL);
    r->js = JSGlobalContextCreateInGroup(r->group, NULL);
    return (uint64_t)(uintptr_t)r;
}

void sj_close(uint64_t h) {
    run *r = (run *)(uintptr_t)h;
    if (!r) return;
    JSGlobalContextRelease(r->js);
    JSContextGroupRef none = NULL;
    if (r->spent || !atomic_compare_exchange_strong(&spare, &none, r->group)) JSContextGroupRelease(r->group);
    free(r->out);
    free(r);
}

void sj_give(uint64_t h, const uint8_t *name, uint64_t name_len, const uint8_t *value, uint64_t value_len) {
    run *r = (run *)(uintptr_t)h;
    if (value_len > LARGE) r->spent = true;
    JSStringRef k = text_of(name, name_len), v = text_of(value, value_len);
    JSObjectSetProperty(r->js, JSContextGetGlobalObject(r->js), k, JSValueMakeString(r->js, v), kJSPropertyAttributeNone, NULL);
    JSStringRelease(k);
    JSStringRelease(v);
}

static int32_t run_it(run *r, JSStringRef code, JSStringRef url) {
    JSValueRef error = NULL, value = JSEvaluateScript(r->js, code, NULL, url, 1, &error);
    if (value) {
        keep(r, value);
        return 0;
    }
    // Running out of time is an exception that holds no error object.
    bool late = error && !JSValueIsObject(r->js, error);
    r->spent = r->spent || late;
    keep_error(r, error);
    return late ? 3 : 1;
}

int32_t sj_eval(uint64_t h, const uint8_t *code, uint64_t code_len, int32_t only_check) {
    run *r = (run *)(uintptr_t)h;
    JSStringRef s = text_of(code, code_len);
    JSValueRef error = NULL;
    int32_t state = 0;
    if (!JSCheckScriptSyntax(r->js, s, NULL, 1, &error)) {
        state = 2;
        keep_error(r, error);
    } else if (!only_check) state = run_it(r, s, NULL);
    JSStringRelease(s);
    return state;
}

int32_t sj_begin(uint64_t h) {
    static _Atomic(JSStringRef) library;
    JSStringRef code = atomic_load(&library), none = NULL;
    if (!code) {
        code = JSStringCreateWithUTF8CString((const char *)PM);
        if (!atomic_compare_exchange_strong(&library, &none, code)) {
            JSStringRelease(code);
            code = none;
        }
    }
    JSStringRef url = JSStringCreateWithUTF8CString("pm.js");
    int32_t state = run_it((run *)(uintptr_t)h, code, url);
    JSStringRelease(url);
    return state;
}

uint64_t sj_size(uint64_t h) { return ((run *)(uintptr_t)h)->out_len; }

void sj_read(uint64_t h, uint8_t *out, uint64_t room) {
    run *r = (run *)(uintptr_t)h;
    memcpy(out, r->out, r->out_len < room ? r->out_len : room);
}
