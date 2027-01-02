#!/bin/sh
# Installs the newest release of Doe for one person, without sudo:
#   curl -fsSL https://raw.githubusercontent.com/jimnguyendev/doe/main/install.sh | sh
# DOE_VERSION picks a release, such as 0.1.0. DOE_RELEASES is another place to get it from, such as a mirror.
# DOE_APPS is the folder for Doe.app on a Mac, and DOE_PREFIX where Doe goes on Linux.
set -eu
releases=${DOE_RELEASES:-https://github.com/jimnguyendev/doe/releases}
releases=${releases%/}

say() { printf '%s\n' "$*"; }
stop() { say "$*" >&2; exit 1; }

case $(uname -s) in Darwin) system=mac kind=zip ;; Linux) system=linux kind=tar.gz ;; *) stop "There is no Doe for $(uname -s) yet." ;; esac
case $(uname -m) in arm64 | aarch64) arch=arm64 ;; x86_64) arch=x86_64 ;; *) stop "There is no Doe for $(uname -m)." ;; esac
[ "$system-$arch" != mac-x86_64 ] || stop "Doe for the Mac needs Apple silicon."

version=${DOE_VERSION:-}
if [ -z "$version" ]; then
  page=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$releases/latest") || stop "Could not reach $releases."
  version=${page##*/v}
fi
case $version in [0-9]*) ;; *) stop "No release of Doe was found at $releases." ;; esac

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
file=doe-$version-$system-$arch.$kind
say "Doe $version for $system, $arch"
curl -fsSL -o "$work/$file" "$releases/download/v$version/$file"
curl -fsSL -o "$work/SHA256SUMS" "$releases/download/v$version/SHA256SUMS"
want=$(awk -v f="$file" '$2 == f { print $1 }' "$work/SHA256SUMS")
if command -v shasum >/dev/null; then got=$(shasum -a 256 "$work/$file"); else got=$(sha256sum "$work/$file"); fi
[ -n "$want" ] && [ "${got%% *}" = "$want" ] || stop "The download is not what the release says it is. Nothing was installed."

if [ "$system" = linux ]; then
  tar xzf "$work/$file" -C "$work"
  sh "$work/doe-$version-linux-$arch/install.sh"
  exit
fi

apps=${DOE_APPS:-/Applications}
if [ ! -w "$apps" ]; then
  [ -z "${DOE_APPS:-}" ] || stop "$apps cannot be written, so nothing was installed."
  apps=$HOME/Applications
  mkdir -p "$apps"
fi
ditto -x -k "$work/$file" "$work/new"
[ ! -e "$apps/Doe.app" ] || mv "$apps/Doe.app" "$work/was" || stop "$apps/Doe.app could not be replaced. Allow it in System Settings, Privacy & Security, App Management."
mv "$work/new/Doe.app" "$apps/Doe.app" || {
  rm -rf "$apps/Doe.app"
  [ ! -e "$work/was" ] || mv "$work/was" "$apps/Doe.app" || { trap - EXIT; stop "No Doe.app is in $apps now. The one before is $work/was."; }
  stop "The new Doe.app could not be put in $apps. The one before is there again."
}
mkdir -p "$HOME/.local/bin"
ln -sf "$apps/Doe.app/Contents/Resources/doe" "$HOME/.local/bin/doe"
say "Doe.app is in $apps, and the command doe in $HOME/.local/bin."
case :$PATH: in *":$HOME/.local/bin:"*) ;; *) say "$HOME/.local/bin is not on your PATH yet. Add this to ~/.zshrc: export PATH=\"\$HOME/.local/bin:\$PATH\"" ;; esac
