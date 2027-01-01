# Jobs to be done

Nguồn: hai tin nhắn của người dùng ngày 01/01/2027, mã nguồn Kurlo v3.4.1 và Hoppscotch 2026.12.0, issue đang mở của Hoppscotch và Bruno. Chưa phỏng vấn ai. Ý suy ra được ghi [giả thuyết].

## Người thực hiện

Chính: một dev backend giữ nhiều service, mỗi service có dev, staging, prod. Người này giao phần lớn việc gọi API cho agent trong terminal rồi tự kiểm lại bằng mắt.

Thứ hai: agent chạy trong thư mục repo. Agent không nhìn được màn hình và trả tiền cho mỗi byte output.

Không có người mua riêng. Không thiết kế cho team cần đồng bộ cloud và phân quyền.

## Job chính

Kiểm chứng một API trả lời đúng như mình nghĩ, và giữ lại cách kiểm đó cho lần sau.

Job cảm xúc: yên tâm rằng agent đã gọi thật và gọi đúng chỗ.

Lúc phát sinh: vừa sửa endpoint, vừa nhận tài liệu của bên khác, hoặc prod báo lỗi và cần gọi lại đúng request đó.

Đang dùng: Postman, curl trong lịch sử shell, file `.http`, nhờ agent viết curl rồi bỏ đi.

Khoảnh khắc khó chịu: agent vừa gọi mười request trong terminal. Muốn xem lại thì phải cuộn log. Collection trong Postman không biết gì về mười request đó.

## Bản đồ job

| Bước | Kết quả cần đạt | Bằng chứng |
| --- | --- | --- |
| Tìm | Giảm thời gian tìm lại request đã từng chạy | Hoppscotch #870 (108 lượt): đưa collection vào Git |
| Chuẩn bị | Giảm số lần token lọt vào file hoặc log | Hoppscotch #4354 (13), Bruno #949 (8), #1841 (6) |
| Xác nhận | Giảm số lần gửi nhầm môi trường hoặc thiếu biến | Kurlo gửi nguyên văn `{{ten}}` khi thiếu biến |
| Gửi | Giảm thời gian từ lúc muốn gọi tới lúc có kết quả | [giả thuyết] |
| Đọc | Đọc được response lớn mà máy không khựng | Bruno #10073: HTML 4,9 MB làm treo giao diện; #5944 (9) |
| So sánh | Biết lần này khác lần trước chỗ nào | [giả thuyết] |
| Lưu | Người và agent thấy cùng một thứ ngay lập tức | Người dùng yêu cầu; Bruno #5498 (12) |
| Chuyển giao | Agent đọc được kết quả mà tốn ít token | Bruno #3111 (11): CLI in response ra stdout |

Có người bỏ qua bước Xác nhận và So sánh, nên đây là bản đồ job, chưa phải journey.

## Bốn lực khi đổi công cụ

- Đẩy: collection và việc agent làm là hai thế giới riêng.
- Kéo: agent làm xong thì mở cửa sổ ra là thấy đủ.
- Lo: mất collection Postman đang có, lộ token, gửi nhầm prod.
- Quen: phím ⌘↩, cú pháp `{{bien}}`, dán curl.

Lo và quen được xử lý bằng import có báo cáo, Keychain, môi trường `careful`, giữ nguyên phím và cú pháp quen.

## Bảng nghiệm thu

Chưa đủ bảng này thì chưa báo xong. Trạng thái: có, thiếu, cố ý bỏ. "Có" nghĩa là đã chạy thật và ghi bằng chứng ở `docs/acceptance.md`.

| # | Job | Chỗ làm | Kurlo và Hoppscotch làm thế nào |
| --- | --- | --- | --- |
| 1 | Agent tạo, sửa, xoá, đổi tên request | CLI, MCP, file TOML | Kurlo có MCP. Hoppscotch không thấy |
| 2 | Người tạo, sửa, xoá, đổi tên, nhân bản, chuyển thư mục | Cửa sổ | Cả hai có |
| 3 | Từ terminal mở đúng request hoặc đúng lần chạy | `doe open` | Không thấy |
| 4 | Thấy agent đã chạy gì | Dải đo sâu, nhãn nguồn | Kurlo có history |
| 5 | File đổi bên ngoài thì cửa sổ đổi theo, không mất bản đang sửa | Cửa sổ | Bruno thiếu |
| 6 | Dán curl thành request | Ô địa chỉ, `doe import` | Cả hai có |
| 7 | Query, header, body (JSON, text, form, multipart, file, GraphQL) | Trang request | Cả hai có |
| 8 | Auth: bearer, basic, digest, API key, OAuth2 client credentials, AWS SigV4, thừa kế từ thư mục | Trang request | Cả hai có thêm NTLM, JWT |
| 9 | Biến theo workspace, thư mục, môi trường; biến động | Trang môi trường | Cả hai có |
| 10 | Secret không nằm trong file, log, history | Keychain | Kurlo mã hoá file riêng |
| 11 | Thiếu biến thì không gửi | Mọi lối gửi | Kurlo gửi nguyên văn |
| 12 | Môi trường nguy hiểm hỏi lại | `careful` | Không thấy |
| 13 | Kiểm response và lấy giá trị cho request sau | `expect`, `capture` | Cả hai có, thêm JavaScript |
| 14 | Chạy cả thư mục, có mã thoát | `doe run`, cửa sổ | Cả hai có |
| 15 | Đọc response: đẹp, thô, header, thời gian từng chặng | Cửa sổ | Cả hai có |
| 16 | Tìm và lọc trong response | Cửa sổ, `--pick` | Cả hai có |
| 17 | Response 50 MB cuộn mượt | Cửa sổ | Kurlo cắt trang từ 4 MB |
| 18 | So hai lần chạy | Cửa sổ, `doe diff` | Kurlo có diff |
| 19 | Tự tạo theme, đổi là thấy ngay | Trang theme, file TOML | Chỉ chọn sẵn |
| 20 | Chuyển từ Postman, OpenAPI | `doe import` | Cả hai có |
| 21 | Xuất thành curl | Nút, `doe export` | Cả hai có |
| 22 | Streaming (SSE) thấy dần | Cửa sổ, CLI | Kurlo có chế độ riêng |

Cố ý bỏ: tài khoản, đồng bộ cloud, mock server, load test, script JavaScript, gRPC, WebSocket, Kafka, MQTT, SOAP. Mỗi thứ là một sản phẩm riêng và chưa có yêu cầu nào nhắc tới.
