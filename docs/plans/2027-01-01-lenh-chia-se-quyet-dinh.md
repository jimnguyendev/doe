# Sổ quyết định: lệnh add, share, plugin (01/01/2027)

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| `add` một pack có `look.toml` thì lấy layout, theme của pack, vẫn giữ plugin đang bật | Thay cả danh sách plugin | Look của người lạ không được tắt plugin đang chặn request |
| Plugin trong `look.toml` của pack mà pack không kèm thì không bật | Bật theo pack | Người dùng chưa được xem nó chạy gì |
| Đang bật mà thiếu file, hỏng, hoặc `look.toml` hỏng thì `send` không gửi | Bỏ qua plugin đó | Không biết nó có `before_send` hay không |
| Ảnh của theme là một mục riêng trong pack, tối đa 8 MB, chỉ .jpg .jpeg .png | Gộp vào theme | Được liệt kê trước khi đồng ý, và không ghi đè ảnh người dùng đã sửa |
| `share` báo lỗi khi theme nhắc một ảnh không có và không đi kèm Doe | Bỏ qua ảnh | Người nhận sẽ thấy theme thiếu ảnh |
| `theme new --picture` không tự sửa `look.toml` | Chọn theme luôn | `theme new` hiện tại chỉ tạo file |
| Agent hoặc stdin không phải terminal phải dùng `--yes` | Hỏi qua stdin | Giống cách chặn ghi vào môi trường careful |
