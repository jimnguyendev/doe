// The same functions as jsc.c, over QuickJS-ng, for systems that come without a JavaScript engine.
#include "quickjs/quickjs.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef __has_embed
static const uint8_t PM[] = {
#embed "pm.js"
, 0 };
#define PM_LEN (sizeof PM - 1)
#else // clang before 19
__asm__(".pushsection .rodata\nsj_pm: .incbin \"pm.js\"\nsj_pm_end: .byte 0\n.popsection");
extern const uint8_t PM[] __asm__("sj_pm"), PM_END[] __asm__("sj_pm_end");
#define PM_LEN ((size_t)(PM_END - PM))
#endif

// A response body is at most 256 MB, and a script holds it as text and again as values.
// Blood gives its threads 8 MB of stack, and so does Linux to the first one.
enum : size_t { MEMORY_MOST = 1u << 30, STACK_MOST = 6u << 20 };

typedef struct {
    JSRuntime *engine;
    JSContext *js;
    double limit_s, last; // seconds for each evaluation, and when this one has to end
    bool late;
    char *out;
    size_t out_len;
} run;

static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static int past_last(JSContext *js, void *data) {
    (void)js;
    run *r = data;
    if (now() > r->last) r->late = true;
    return r->late;
}

// Errors tell their line as they do in JavaScriptCore: `line`, and `sourceURL` when the file has a name.
// What JavaScriptCore does not have goes, so that a script written here runs on a Mac too.
static const char LIKE_A_MAC[] =
    "for (const name of ['performance', 'queueMicrotask', 'DOMException', 'SharedArrayBuffer']) delete globalThis[name];"
    "{ const at = e => /^ *at (?:.*\\()?([^()\\s]+?):(\\d+):\\d+\\)?$/m.exec(e.stack);"
    "  const tell = (name, get) => Object.defineProperty(Error.prototype, name, { configurable: true, get() { const w = at(this); return w ? get(w) : undefined },"
    "    set(value) { Object.defineProperty(this, name, { value, writable: true, configurable: true }) } });"
    "  tell('line', w => +w[2]); tell('sourceURL', w => w[1] === 'script' ? undefined : w[1]) }";

static void keep(run *r, JSValueConst value) {
    free(r->out);
    r->out = NULL;
    r->out_len = 0;
    size_t n = 0;
    const char *s = JS_ToCStringLen(r->js, &n, value);
    if (!s) { JS_FreeValue(r->js, JS_GetException(r->js)); return; }
    r->out = malloc(n ? n : 1);
    if (r->out) { memcpy(r->out, s, n); r->out_len = n; }
    JS_FreeCString(r->js, s);
}

static JSValue eval(run *r, const char *code, size_t n, const char *name, int flags) {
    return JS_Eval(r->js, code, n, name, JS_EVAL_TYPE_GLOBAL | flags);
}

static void keep_error(run *r, JSValue error) {
    static const char f[] = "(function (e) { var l = e && e.line; return (e && e.name ? e.name + ': ' + e.message : String(e)) + (l ? ' (line ' + l + ')' : '') })";
    JSValue fn = eval(r, f, sizeof f - 1, "pm.js", 0), said = JS_Call(r->js, fn, JS_UNDEFINED, 1, &error);
    keep(r, said);
    JS_FreeValue(r->js, said);
    JS_FreeValue(r->js, fn);
    JS_FreeValue(r->js, error);
}

void sj_close(uint64_t h) {
    run *r = (run *)(uintptr_t)h;
    if (!r) return;
    if (r->js) JS_FreeContext(r->js);
    if (r->engine) JS_FreeRuntime(r->engine);
    free(r->out);
    free(r);
}

uint64_t sj_open(double limit_s) {
    run *r = calloc(1, sizeof *r);
    if (!r) return 0;
    r->limit_s = limit_s;
    r->last = now() + limit_s;
    r->engine = JS_NewRuntime();
    if (r->engine) {
        JS_SetMemoryLimit(r->engine, MEMORY_MOST);
        JS_SetMaxStackSize(r->engine, STACK_MOST);
        JS_SetInterruptHandler(r->engine, past_last, r);
        r->js = JS_NewContext(r->engine);
    }
    if (!r->js) { sj_close((uint64_t)(uintptr_t)r); return 0; }
    JS_FreeValue(r->js, eval(r, LIKE_A_MAC, sizeof LIKE_A_MAC - 1, "pm.js", 0));
    return (uint64_t)(uintptr_t)r;
}

// Puts text under a global name, so that no value is ever pasted into code.
void sj_give(uint64_t h, const uint8_t *name, uint64_t name_len, const uint8_t *value, uint64_t value_len) {
    run *r = (run *)(uintptr_t)h;
    JSValue global = JS_GetGlobalObject(r->js);
    JSAtom k = JS_NewAtomLen(r->js, (const char *)name, name_len);
    if (JS_SetProperty(r->js, global, k, JS_NewStringLen(r->js, (const char *)value, value_len)) < 0) JS_FreeValue(r->js, JS_GetException(r->js));
    JS_FreeAtom(r->js, k);
    JS_FreeValue(r->js, global);
}

// 0 ok, 1 it threw, 2 it cannot be read, 3 it ran out of time. The result or the error is then in `sj_read`.
static int32_t eval_named(run *r, const char *code, size_t n, bool only_check, const char *name) {
    bool stopped = r->late; // what waits in a script that was stopped is never run
    r->late = false;
    r->last = now() + r->limit_s;
    JSValue f = eval(r, code, n, name, JS_EVAL_FLAG_COMPILE_ONLY);
    if (JS_IsException(f)) {
        keep_error(r, JS_GetException(r->js));
        return 2;
    }
    if (only_check) { JS_FreeValue(r->js, f); return 0; }
    JSValue value = JS_EvalFunction(r->js, f);
    int32_t state = JS_IsException(value);
    if (state) keep_error(r, JS_GetException(r->js));
    else keep(r, value);
    JS_FreeValue(r->js, value);
    JSContext *of;
    while (!stopped && !r->late && JS_IsJobPending(r->engine))
        if (JS_ExecutePendingJob(r->engine, &of) < 0) JS_FreeValue(of, JS_GetException(of));
    return r->late ? 3 : state;
}

int32_t sj_eval(uint64_t h, const uint8_t *code, uint64_t code_len, int32_t only_check) {
    // The engine reads the byte after the code, and wants it to be 0.
    char *s = malloc(code_len + 1);
    if (!s) return 1;
    if (code_len) memcpy(s, code, code_len);
    s[code_len] = 0;
    int32_t state = eval_named((run *)(uintptr_t)h, s, code_len, only_check, "script");
    free(s);
    return state;
}

// Puts `pm` and its helpers in place, from what was given before. It has a name, so that a line
// number of its own is not told as a line of the user's script.
int32_t sj_begin(uint64_t h) { return eval_named((run *)(uintptr_t)h, (const char *)PM, PM_LEN, false, "pm.js"); }

uint64_t sj_size(uint64_t h) { return ((run *)(uintptr_t)h)->out_len; }

void sj_read(uint64_t h, uint8_t *out, uint64_t room) {
    run *r = (run *)(uintptr_t)h;
    if (r->out) memcpy(out, r->out, r->out_len < room ? r->out_len : room);
}
