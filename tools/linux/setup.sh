#!/bin/sh
# What building the window needs on Linux, beyond the packages of docs/linux.md. Puts wgpu-native and
# the Wayland input method bindings in one folder, with a Clang wrapper Blood is pointed at.
#   sh tools/linux/setup.sh [folder]      (usual: ~/.local/share/doe-build)
#   export BLOOD_CC=<folder>/bin/doe-clang
set -eu
to=${1:-$HOME/.local/share/doe-build}
version=v29.0.1.1
case $(uname -m) in
  aarch64) arch=aarch64 sum=015fcdf1dbae82e614a783cc38017e5399ae0927a889fe9b69c9b664bc61b47a ;;
  x86_64) arch=x86_64 sum=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a ;;
  *) echo "wgpu-native has no build for $(uname -m)" >&2; exit 1 ;;
esac
clang=
for c in clang-21 clang-20 clang-19 clang; do if command -v $c >/dev/null; then clang=$(command -v $c); break; fi; done
[ -n "$clang" ] || { echo "Clang 19 or newer is needed" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "https://github.com/gfx-rs/wgpu-native/releases/download/$version/wgpu-linux-$arch-release.zip" -o "$tmp/wgpu.zip"
echo "$sum  $tmp/wgpu.zip" | sha256sum -c - >/dev/null || { echo "wgpu-native is not the file it should be" >&2; exit 1; }
mkdir "$tmp/wgpu" && unzip -q "$tmp/wgpu.zip" -d "$tmp/wgpu"
mkdir -p "$to/bin" "$to/lib" "$to/include/third_party"
cp -R "$tmp/wgpu/include/webgpu" "$to/include/"
# The static one, so the program runs without a library beside it.
cp "$tmp/wgpu/lib/libwgpu_native.a" "$to/lib/"

# pkg/ui turns its Wayland input method on when it finds these two, and does not come with them.
xml=$(pkg-config --variable=pkgdatadir wayland-protocols)/unstable/text-input/text-input-unstable-v3.xml
wayland-scanner client-header "$xml" "$to/include/third_party/text-input-unstable-v3-client-protocol.h"
wayland-scanner private-code "$xml" "$to/include/third_party/text-input-unstable-v3-protocol.c"

cat > "$to/bin/doe-clang" <<END
#!/bin/sh
exec $clang -DUI_LINUX_HAS_WGPU=1 -I"$to/include" -L"$to/lib" "\$@"
END
chmod +x "$to/bin/doe-clang"
echo "export BLOOD_CC=$to/bin/doe-clang"
