# Sổ quyết định: bù tính năng cho core và CLI (01/01/2027)

## Thứ tự request

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| `order = [...]` trong `folder.toml`, mỗi tên một dòng | `seq = 3` trong từng request như Bruno | Đổi chỗ một request chỉ sửa một file. Hai người thêm hai request ở hai nhánh không đụng nhau vì file mới không cần có tên trong danh sách |
| Tên không có trong danh sách đứng sau, theo bảng chữ cái | Báo lỗi | Agent và người thêm file bằng tay không phải biết tới `order` |
| Tên trong danh sách mà không có file thì bỏ qua | Báo lỗi | Sau khi merge nhánh xoá request vẫn mở được workspace |
| Một tên chỉ cả request lẫn thư mục trùng tên | `users/` cho thư mục | Trùng tên hiếm gặp, và hai dòng đó vốn đứng cạnh nhau |
| Nhập file chỉ ghi `order` khi thứ tự khác bảng chữ cái | Luôn ghi | Bớt file |
| Window và CLI cùng gọi `keep_import` | Mỗi bên tự ghi | Window đang bỏ mất biến của collection và ghi đè header của thư mục có sẵn |
