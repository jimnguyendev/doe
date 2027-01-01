# Sổ quyết định: Doe (01/01/2027)

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| Tên Doe, lệnh `doe` | Fathom, Plumb, Leadline | Ngắn, dễ đọc với người Việt. Tìm trên GitHub không thấy API client nào trùng |
| Mỗi request một file TOML | YAML, định dạng riêng, một file JSON | Chuỗi `'''` giữ nguyên body JSON, agent viết đúng ngay, diff trong Git đọc được |
| Id của request là đường dẫn file | UUID | Agent gõ được, không phải tra. Đổi tên là đổi id |
| Hai chương trình: `doe` và `Doe.app` | Một binary | CLI không phải nạp AppKit và Metal nên mở nhanh |
| Người và agent nói chuyện qua file | Server nền, socket | Không có tiến trình phải giữ sống. App tắt thì CLI vẫn chạy |
| Gửi bằng libcurl của macOS, gọi qua một shim C | `pkg/http` của Blood | `pkg/http` tự ghi là chưa audit TLS, thiếu proxy và không tự lùi từ HTTP/2. libcurl có thời gian từng chặng, digest, SigV4 |
| Giao diện bằng `pkg/ui` của Blood, vẽ Metal | SwiftUI | Yêu cầu viết bằng Blood |
| Secret trong Keychain, file chỉ ghi tên | Mã hoá file riêng | Không phải giữ thêm một khoá |
| Thiếu biến thì không gửi | Gửi nguyên văn như Kurlo | Job "Xác nhận" |
| Phép kiểm là một dòng chữ: `json.id exists` | Bảng ba ô, JavaScript | Người và agent viết cùng một cú pháp |
| Method không tô màu theo loại | Năm màu như Postman | Giá trị bình thường phải lặng. Tránh giống hai bên kia |
| Giao diện tiếng Anh | Tiếng Việt, hai ngôn ngữ | Thuật ngữ HTTP là tiếng Anh, agent đọc cùng chuỗi đó |

## Tầm nhìn và hướng giao diện (01/01/2027)

Tầm nhìn đề xuất, chưa được người dùng chốt: agent dựng và chạy bộ API, người nhìn thấy ngay trong một app Mac native và sửa tiếp được. Cảnh để quay demo: terminal bên trái, request hiện dần trong cửa sổ bên phải, một lần chạy đỏ, bấm vào là thấy khác chỗ nào.

Bản prototype đầu bị chê xấu, vì chưa chạy `ui-research` và chưa dựng nhiều hướng. Bản thứ hai đẹp hơn nhưng người dùng thấy "người không dùng được": ô địa chỉ không có khung, không có chỗ thêm header, sửa auth, lưu, copy. Từ đây giữ các thói quen mà Yaak, Bruno, Kurlo, Hoppscotch và HTTPie đều có, chỉ khác ở phần response, ở việc thấy agent làm gì, và ở khả năng tuỳ biến.

## Kiến trúc phần giao diện (01/01/2027)

Theo yêu cầu của người dùng, thử kiến trúc `packages/mosaic` của Clerk: tokens, primitives, components, blocks, features, kèm tài liệu cho agent và bộ kiểm tra layer (`app/tools/ui.mjs`).

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| Gallery vẽ từng thành phần ra PNG bằng renderer thật | Storybook, HTML | Nhìn đúng thứ app sẽ vẽ, không phải mở cửa sổ |
| Một model duy nhất, `features/app/model.blood` | Mỗi feature một model | Chỉ có một workspace và một request đang gửi. Tách ra thì các model phải gọi nhau |
| Chữ nằm trong view | File messages riêng như Mosaic | Chỉ có một ngôn ngữ |
| `ui` của Blood làm lớp primitives | Viết lại focus, phím, gõ chữ | Blood đã có và đã có test |
