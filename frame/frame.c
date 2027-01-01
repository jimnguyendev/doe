// pkg/ui leaves the title bar to the compositor and has no call that moves or sizes a window. GNOME
// draws none for Wayland windows, so Doe draws its own, and needs the window's xdg_toplevel for it.
// pkg/ui keeps that to itself. This file stands between it and libwayland: it defines
// wl_proxy_add_listener, which every listener goes through, notes the three objects it needs and
// passes everything on. Nothing here runs on X11 or on other systems.
#ifdef __linux__
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wayland-client.h>

// Requests of xdg_toplevel, by their place in xdg-shell.xml.
enum { MOVE = 5, RESIZE = 6, SET_MAXIMIZED = 9, UNSET_MAXIMIZED = 10, SET_MINIMIZED = 13 };
enum { STATE_MAXIMIZED = 1, DECORATION_SERVER = 2, BUTTON_LEFT = 0x110 };

typedef void (*fn)(void);
typedef struct { void (*configure)(void *, struct wl_proxy *, int32_t, int32_t, struct wl_array *); fn close; } TopListener;
typedef struct { void (*configure)(void *, struct wl_proxy *, uint32_t); } DecorationListener;

static struct {
    struct wl_proxy *top, *seat;
    TopListener top_next, top_own;
    DecorationListener deco_next, deco_own;
    struct wl_pointer_listener pointer_next, pointer_own;
    bool maximized, decorated, down, grabbed;
    uint32_t serial;
} g;

static void top_configure(void *d, struct wl_proxy *p, int32_t w, int32_t h, struct wl_array *states) {
    g.maximized = false;
    uint32_t *s;
    wl_array_for_each(s, states) if (*s == STATE_MAXIMIZED) g.maximized = true;
    g.top_next.configure(d, p, w, h, states);
}

static void deco_configure(void *d, struct wl_proxy *p, uint32_t mode) {
    g.decorated = mode == DECORATION_SERVER;
    g.deco_next.configure(d, p, mode);
}

static void pointer_button(void *d, struct wl_pointer *p, uint32_t serial, uint32_t time, uint32_t button, uint32_t state) {
    if (button == BUTTON_LEFT) {
        g.down = state == WL_POINTER_BUTTON_STATE_PRESSED;
        if (g.down) { g.serial = serial; g.grabbed = false; }
    }
    g.pointer_next.button(d, p, serial, time, button, state);
}

// The compositor takes the pointer for a move and never says that the button was let go.
static void pointer_leave(void *d, struct wl_pointer *p, uint32_t serial, struct wl_surface *s) {
    if (g.grabbed && g.down) {
        g.down = false;
        g.pointer_next.button(d, p, serial, 0, BUTTON_LEFT, WL_POINTER_BUTTON_STATE_RELEASED);
    }
    g.pointer_next.leave(d, p, serial, s);
}

int wl_proxy_add_listener(struct wl_proxy *p, fn *impl, void *data) {
    static int (*next)(struct wl_proxy *, fn *, void *);
    if (!next) next = (int (*)(struct wl_proxy *, fn *, void *))dlsym(RTLD_NEXT, "wl_proxy_add_listener");
    if (!next) abort();
    const char *name = wl_proxy_get_class(p);
    // From version 4 on a toplevel has more events than these two.
    if (strcmp(name, "xdg_toplevel") == 0 && wl_proxy_get_version(p) < 4) {
        g.top = p;
        g.decorated = g.maximized = false;
        memcpy(&g.top_next, impl, sizeof g.top_next);
        g.top_own = (TopListener){top_configure, g.top_next.close};
        impl = (fn *)&g.top_own;
    } else if (strcmp(name, "zxdg_toplevel_decoration_v1") == 0) {
        // Until the compositor says otherwise, which is before the window is first drawn.
        g.decorated = true;
        memcpy(&g.deco_next, impl, sizeof g.deco_next);
        g.deco_own.configure = deco_configure;
        impl = (fn *)&g.deco_own;
    } else if (strcmp(name, "wl_seat") == 0) {
        g.seat = p;
    } else if (strcmp(name, "wl_pointer") == 0) {
        memcpy(&g.pointer_next, impl, sizeof g.pointer_next);
        g.pointer_own = g.pointer_next;
        g.pointer_own.button = pointer_button;
        g.pointer_own.leave = pointer_leave;
        impl = (fn *)&g.pointer_own;
    }
    return next(p, impl, data);
}

static void ask(uint32_t request) { if (g.top) wl_proxy_marshal_flags(g.top, request, NULL, wl_proxy_get_version(g.top), 0); }

int32_t doe_frame_own(void) { return g.top && !g.decorated; }
int32_t doe_frame_maximized(void) { return g.maximized; }
void doe_frame_minimize(void) { ask(SET_MINIMIZED); }
void doe_frame_maximize(void) { ask(g.maximized ? UNSET_MAXIMIZED : SET_MAXIMIZED); }

static bool grab(void) {
    if (!g.top || !g.seat || !g.down || g.grabbed) return false;
    return g.grabbed = true;
}
void doe_frame_move(void) { if (grab()) wl_proxy_marshal_flags(g.top, MOVE, NULL, wl_proxy_get_version(g.top), 0, g.seat, g.serial); }
void doe_frame_resize(uint32_t edge) { if (grab()) wl_proxy_marshal_flags(g.top, RESIZE, NULL, wl_proxy_get_version(g.top), 0, g.seat, g.serial, edge); }
#else
#include <stdint.h>
int32_t doe_frame_own(void) { return 0; }
int32_t doe_frame_maximized(void) { return 0; }
void doe_frame_minimize(void) {}
void doe_frame_maximize(void) {}
void doe_frame_move(void) {}
void doe_frame_resize(uint32_t edge) { (void)edge; }
#endif
