# Doe trên Linux và Windows

Mac dùng đồ có sẵn của hệ. Linux và Windows không có những thứ đó, nên mỗi chỗ cần một bản thay.

| Phần | Mac | Linux | Windows |
|---|---|---|---|
| Gửi request | libcurl của hệ | libcurl của distro | libcurl link tĩnh |
| Giải nén, băm | Compression, CommonCrypto, zlib | libcurl và zlib, libbrotlidec, băm của libcrypto hoặc mã tự viết | như Linux, link tĩnh |
| JavaScript | JavaScriptCore của hệ | QuickJS-ng kèm trong mã | QuickJS-ng kèm trong mã |
| Theo dõi file | FSEvents | inotify | ReadDirectoryChangesW |
| Secret | Keychain | Secret Service qua `secret-tool` | Credential Manager |
| Sandbox cho plugin | sandbox-exec | bubblewrap | chưa có, plugin không chạy |
| Icon | SF Symbols | font icon kèm theo | font icon kèm theo |
| Cửa sổ | Metal | Wayland hoặc X11, Vulkan | D3D12 |

Thiếu một thứ của hệ thì Doe nói rõ thiếu gì và cài thế nào. Không bao giờ lùi về cách kém an toàn hơn mà không nói, ví dụ ghi secret ra file thường hoặc chạy plugin không có sandbox.
