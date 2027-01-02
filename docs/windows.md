# Windows

## Install

Doe needs 64-bit Windows 10 or 11 on a processor from Intel or AMD with AVX2, which those since about 2013 have. The window also needs a graphics driver with Direct3D 12.

```powershell
irm https://raw.githubusercontent.com/jimnguyendev/doe/main/install.ps1 | iex
```

It checks the download, puts Doe in `%LOCALAPPDATA%\Programs\Doe` and in the Start menu, adds its folder to your PATH, and does not ask for an administrator. `DOE_PREFIX` puts it elsewhere. From a zip you downloaded yourself:

```powershell
powershell -ExecutionPolicy Bypass -File doe-0.4.0-windows-x86_64\install.ps1
```

For a new version close Doe and run the first line again. `doe update --check` and About Doe say whether there is one.

The programs are not signed. Windows may warn about a zip that came through a browser.

To take it away: `powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Doe\install.ps1" -Uninstall`.

| What | Where |
| --- | --- |
| Settings, themes, layouts | `%APPDATA%\Doe` |
| History and what was captured | `%LOCALAPPDATA%\Doe` |
| Secrets | The Credential Manager, under names that start with `Doe:` |

Fetching a pack from GitHub needs `git`: `winget install Git.Git`.

Ids of requests have `/` on every system, so a workspace from a Mac works as it is. What does not work yet is in [limits.md](limits.md).

## Build

With Blood 0.0.30, Node 18 or later, Visual Studio Build Tools with the C++ workload, LLVM 19 or later on the PATH, and [vcpkg](https://vcpkg.io) in `VCPKG_ROOT`:

```powershell
git config core.autocrlf false
node tools/windows/setup.mjs
node tools/windows/package.mjs
```

The first builds libcurl, nghttp2, zlib and brotli into `wire/windows/vcpkg`. The second leaves the zip in `build/`. TLS is the one of Windows, so Doe trusts the certificates that Windows trusts.
