# QuickJS-ng 0.19.0

`quickjs-amalgam.c` and `quickjs.h` are from `quickjs-amalgam.zip` of the release
<https://github.com/quickjs-ng/quickjs/releases/tag/v0.19.0>, unchanged. The archive has the SHA-256
`755a7a2f1c432402e31d7b7e903be09ce30d73a3be6ed4c9f219e1c0621946c7`. `LICENSE` (MIT) is from the same tag.

It is built without `QJS_BUILD_LIBC`, so there are no `std` and `os` modules in it. To update, take the
same two files of a newer release, change this file, and run `blood test script` on Linux.
