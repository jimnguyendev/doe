#!/bin/sh
# Installs Doe for one person, without sudo:   sh install.sh
# Takes it away again:                         sh install.sh --uninstall
# DOE_PREFIX is where it goes, ~/.local when it is not set.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
to=${DOE_PREFIX:-$HOME/.local}
case $to in /*) ;; *) echo "DOE_PREFIX is $to, which is not a full path." >&2; exit 2 ;; esac
desktop=$to/share/applications/doe.desktop
icon=$to/share/icons/hicolor/scalable/apps/doe.svg
bundle_arch=@ARCH@

uninstall() {
  rm -f "$to/bin/doe" "$to/bin/doe-app" "$desktop" "$icon"
  rm -rf "$to/share/doe" "$to/share/licenses/doe"
  echo "Doe is gone from $to."
  echo "Your history and settings are still in ${XDG_STATE_HOME:-$HOME/.local/state}/doe and $HOME/.config/doe."
}

case ${1:-} in
  '') ;;
  --uninstall) uninstall; exit 0 ;;
  *) echo "usage: sh install.sh [--uninstall]" >&2; exit 2 ;;
esac

[ -x "$here/bin/doe-app" ] || { echo "Run install.sh from the folder the archive made." >&2; exit 1; }
case $(uname -m) in aarch64) arch=arm64 ;; *) arch=$(uname -m) ;; esac
[ "$arch" = "$bundle_arch" ] || { echo "This is Doe for $bundle_arch, and this computer is $arch." >&2; exit 1; }

# A program that runs cannot be written over, but its name can be given to another file.
put() { mkdir -p "$(dirname "$2")"; cp "$1" "$2.new"; chmod "$3" "$2.new"; mv -f "$2.new" "$2"; }
for program in doe doe-app; do put "$here/bin/$program" "$to/bin/$program" 755; done
for folder in doe/fonts licenses/doe; do
  for file in "$here/share/$folder"/*; do put "$file" "$to/share/$folder/${file##*/}" 644; done
done
put "$here/install.sh" "$to/share/doe/install.sh" 644
put "$here/share/doe/update.sh" "$to/share/doe/update.sh" 644
put "$here/share/icons/hicolor/scalable/apps/doe.svg" "$icon" 644
mkdir -p "$(dirname "$desktop")"
bin=$(printf '%s' "$to/bin" | sed 's/["`$]/\\\\&/g; s/%/%%/g; s/[\\&|]/\\&/g')
sed "s|@BIN@|$bin|" "$here/share/applications/doe.desktop" > "$desktop"
touch "$to/share/icons/hicolor"
echo "Doe is in $to/bin. To take it away: sh $to/share/doe/install.sh --uninstall"
case :$PATH: in *":$to/bin:"*) ;; *) echo "$to/bin is not on your PATH yet. Add this to your shell's start file: export PATH=\"$to/bin:\$PATH\"" ;; esac

ids=" $(. /etc/os-release 2>/dev/null && echo "${ID:-} ${ID_LIKE:-}") "
case $ids in
  *" debian "* | *" ubuntu "*) family=1 command='sudo apt install' ;;
  *" fedora "* | *" rhel "*) family=2 command='sudo dnf install' ;;
  *" arch "*) family=3 command='sudo pacman -S' ;;
  *) family=0 command= ;;
esac
packages=
lacks() {
  echo "Missing: $1, $2"
  shift 2
  [ $family = 0 ] || { shift $((family - 1)); packages="$packages $1"; }
}
# What is missing, what for, then the package on Debian, Fedora and Arch.
for library in $(ldd "$to/bin/doe" "$to/bin/doe-app" 2>/dev/null | awk '/not found/ { print $1 }' | sort -u); do
  need="without it Doe does not start"
  case $library in
    libcurl.*) lacks $library "$need" libcurl4 libcurl curl ;;
    libz.*) lacks $library "$need" zlib1g zlib zlib ;;
    libbrotlidec.*) lacks $library "$need" libbrotli1 libbrotli brotli ;;
    libwayland-client.*) lacks $library "$need" libwayland-client0 libwayland-client wayland ;;
    libxkbcommon.*) lacks $library "$need" libxkbcommon0 libxkbcommon libxkbcommon ;;
    libxcb.*) lacks $library "$need" libxcb1 libxcb libxcb ;;
    libxcb-randr.*) lacks $library "$need" libxcb-randr0 libxcb libxcb ;;
    libharfbuzz.*) lacks $library "$need" libharfbuzz0b harfbuzz harfbuzz ;;
    libfontconfig.*) lacks $library "$need" libfontconfig1 fontconfig fontconfig ;;
    libfreetype.*) lacks $library "$need" libfreetype6 freetype freetype2 ;;
    libgcc_s.*) lacks $library "$need" libgcc-s1 libgcc gcc-libs ;;
    *) echo "Missing: $library, $need" ;;
  esac
done
set -- /usr/share/vulkan/icd.d/*.json /etc/vulkan/icd.d/*.json
[ -e "$1" ] || [ -e "$2" ] || lacks "a Vulkan driver" "without it the window does not open" mesa-vulkan-drivers "vulkan-loader mesa-vulkan-drivers" "vulkan-icd-loader vulkan-driver"
[ -x /usr/bin/secret-tool ] || lacks secret-tool "for secrets" "libsecret-tools gnome-keyring" "libsecret gnome-keyring" "libsecret gnome-keyring"
[ -x /usr/bin/bwrap ] || lacks bwrap "for plugins" bubblewrap bubblewrap bubblewrap
command -v zenity >/dev/null || command -v kdialog >/dev/null || lacks zenity "to choose files in the window" zenity zenity zenity
case ${LC_ALL:-${LC_MESSAGES:-${LANG:-}}} in
  zh_TW* | zh_HK* | zh_MO*) ;;
  zh*) [ -n "$(fc-list :lang=zh-cn family 2>/dev/null)" ] || lacks "a Chinese font" "for the window in Chinese" fonts-noto-cjk google-noto-sans-cjk-fonts noto-fonts-cjk ;;
esac
command -v xdg-open >/dev/null || lacks xdg-open "to open links" xdg-utils xdg-utils xdg-utils
[ -z "$packages" ] || echo "Install them with: $command$(printf '%s\n' $packages | awk '!had[$0]++ { printf " %s", $0 }')"
