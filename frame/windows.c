// pkg/ui keeps the shadow, the edges and the three buttons of a window without a title bar.
#include <stdbool.h>
#include <stdint.h>
#include <windows.h>

// From pkg/ui/win/ui_win.h, which is not on the include path of other packages.
void *blood_win_hwnd_for_host(uint64_t host);
uint32_t blood_win_set_titlebar(void *hwnd, float height, uint32_t flags, const float *rects, uint32_t count);

static HWND own;

uint32_t doe_frame_bar(uint64_t host) {
    HWND now = blood_win_hwnd_for_host(host);
    // At height 0 pkg/ui leaves the whole top to Doe, whose tabs and buttons lie there.
    if (now != own) own = now && blood_win_set_titlebar(now, 0, 0, NULL, 0) ? now : NULL;
    return own ? 2 : 0;
}

int32_t doe_frame_maximized(void) { return own && IsZoomed(own); }
void doe_frame_minimize(void) { if (own) PostMessageW(own, WM_SYSCOMMAND, SC_MINIMIZE, 0); }
void doe_frame_maximize(void) { if (own) PostMessageW(own, WM_SYSCOMMAND, IsZoomed(own) ? SC_RESTORE : SC_MAXIMIZE, 0); }

void doe_frame_move(void) {
    POINT at, in;
    if (!own || !GetCursorPos(&at) || GetKeyState(VK_LBUTTON) >= 0) return;
    in = at;
    ScreenToClient(own, &in);
    // Windows keeps the pointer while it moves the window, and pkg/ui would wait for the button to be let go.
    PostMessageW(own, WM_LBUTTONUP, 0, MAKELPARAM(in.x, in.y));
    PostMessageW(own, WM_NCLBUTTONDOWN, HTCAPTION, MAKELPARAM(at.x, at.y));
}

void doe_frame_resize(uint32_t edge) { (void)edge; }
