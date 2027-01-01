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

## Biến trong đường dẫn

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| `:id` cần giá trị trong `[path]`, thiếu thì không gửi | Tự lấy biến `id` | Giống Postman. Muốn dùng biến thì ghi `id = "{{id}}"`, và file nhập vào được ghi sẵn như vậy |
| Giá trị `.` và `..` bị từ chối | Mã hoá thành `%2E` | libcurl và server vẫn hiểu `%2E%2E` là lên một cấp |
| Dán curl có `/:id` thì giữ nguyên, lúc gửi sẽ hỏi giá trị | Đổi thành `%3Aid` | Lệnh kiểu này gần như luôn chép từ tài liệu API |

## Giá trị tự sinh

Một bảng mẫu trong `core/src/made_up.blood` (`[a|b]`, `%d`, `{{$tên}}`), script nhận đúng bảng đó nên request và `replaceIn` không lệch nhau. Email dùng `example.com`, số điện thoại dùng dải `555-01xx`, IPv6 dùng `2001:db8::/32`, để không trúng người thật.

## Xem thứ đã gửi (`--sent`)

- Header lấy từ libcurl, là thứ đã ghi ra socket, không dựng lại từ file. Sau redirect thì đó là request cuối.
- Body lưu trong history ở field `request_body`, đã che secret và cắt ở 16 KB. Body là file thì chỉ ghi `@đường-dẫn`.
- In với dấu `> ` như `curl -v`. Đi kèm `--pick` thì phần này ra stderr để stdout chỉ còn giá trị.
- Cửa sổ dùng `sent_text(run)`.

## Nhập từ HAR, Insomnia, Bruno, `.http`

| Đã chọn | Phương án khác | Lý do |
| --- | --- | --- |
| Credential trong file không được ghi ra đĩa. Chỗ đó thành `{{token}}`, `{{password}}`…, kèm lệnh `doe secret set` để người dùng tự đặt | Ghi nguyên văn rồi cảnh báo | File request nằm trong git. Nhận ra qua ô auth, tên header, query, form, biến và key JSON. Cùng một giá trị thì dùng chung một tên |
| Áp dụng cho mọi đường nhập, kể cả `doe import 'curl …'`. OpenAPI thì không | Chỉ áp dụng cho bốn loại file mới | Giá trị trong OpenAPI là ví dụ của tài liệu. Dán curl vào ô địa chỉ trong cửa sổ vẫn giữ nguyên vì chưa ghi file |
| Script của Bruno, Insomnia, JetBrains được đổi tên hàm sang `pm`, hàm nào không có thì báo | Viết lớp `bru`, `req`, `res` giả trong pm.js | File nhập xong là script của Doe, đọc và sửa được luôn |
| HAR bỏ ảnh, style, script, document GET, OPTIONS, cookie và header do trình duyệt tự thêm | Giữ hết | Một trang thường có vài trăm request, chỉ vài cái là API |
| `{{login.response.body.$.token}}` trong `.http` thành capture ở request `login` | Báo không hỗ trợ | Doe có sẵn capture, và đây là cách nối request duy nhất của REST Client |
| `from_path` nhận cả `bruno.json` và nhập thư mục chứa nó | Bắt chọn thư mục | Hộp chọn file của cửa sổ chỉ chọn được file |
