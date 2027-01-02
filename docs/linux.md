# Linux

## Install

Doe needs glibc 2.38 or later: Ubuntu 24.04, Debian 13, Fedora 39.

```sh
tar xzf doe-0.3.0-linux-arm64.tar.gz
sh doe-0.3.0-linux-arm64/install.sh
```

It goes to `~/.local`, without sudo. `DOE_PREFIX=/some/folder` puts it elsewhere. When something is missing, the script names it and the command that installs it.

| Needed for | On Debian and Ubuntu |
| --- | --- |
| Starting | `libcurl4` |
| The window | Wayland or X11, and a Vulkan driver such as `mesa-vulkan-drivers` |
| Secrets | `libsecret-tools`, and a keyring such as `gnome-keyring` |
| Plugins | `bubblewrap` |
| Choosing files | `zenity`, or `kdialog` on KDE |
| Opening links | `xdg-utils` |
| A window in Chinese | `fonts-noto-cjk` |

In Chinese, Doe wears a font of this computer that has Chinese letters, unless the one chosen in Settings has them. In another language the letters of a response come from the chosen font only, so for Chinese, Japanese or Korean answers choose `Noto Sans Mono CJK SC` as the code font.

For a new version: `doe update`, or Update in the window.

To take it away: `sh ~/.local/share/doe/install.sh --uninstall`. History stays in `~/.local/state/doe` and settings in `~/.config/doe`.

What does not work yet is in [limits.md](limits.md).

## Build

On Ubuntu 24.04, with Blood 0.0.30 and Node 18 or later:

```sh
sudo apt install git clang-19 lld-19 curl unzip pkg-config libcurl4-openssl-dev zlib1g-dev libbrotli-dev \
  libwayland-dev wayland-protocols libxcb1-dev libxcb-randr0-dev libxkbcommon-dev \
  libfreetype-dev libharfbuzz-dev libfontconfig-dev
sh tools/linux/setup.sh
export BLOOD_CC=~/.local/share/doe-build/bin/doe-clang
node tools/linux/package.mjs
```

The archive is made for the processor it is built on, in `build/`.
