# User journeys

Mỗi hành trình có điểm hỏng và câu nghiệm thu. Câu nghiệm thu được chạy thật trên app, kết quả ở `docs/acceptance.md`.

## A. Agent làm, người xem lại (hành trình chính)

Kích hoạt: trong repo, người dùng nhờ agent kiểm các endpoint `users`.

1. Agent gọi `doe ls`, thấy trống, tạo ba request bằng `doe new` hoặc ghi thẳng file.
2. Agent chạy `doe run users -e dev`. Mỗi request một dòng, sai thì có lý do.
3. Người dùng gõ `doe open users/create`.
4. Cửa sổ hiện đúng request đó, response vừa chạy, và ai đã chạy.

Điểm hỏng: app chưa mở, app đang mở workspace khác, request vừa bị xoá, file sai cú pháp.

Nghiệm thu: sau bước 3 người dùng không bấm gì thêm mà thấy response của agent.

## B. Người sửa, agent chạy tiếp

1. Người dùng sửa header, thêm một phép kiểm, bấm ⌘S.
2. Agent gọi `doe show users/create`, thấy bản mới.
3. Agent đổi tên và xoá một request khác. Danh sách trong cửa sổ đổi theo.

Điểm hỏng: hai bên cùng sửa một request.

Nghiệm thu: danh sách đổi trong một giây. Bản đang sửa dở không bị ghi đè, app báo file đã đổi và cho chọn giữ bản nào.

## C. Dán curl rồi giữ lại

1. Copy curl từ DevTools, ⌘N, ⌘V vào ô địa chỉ.
2. App tách method, URL, header, body.
3. ⌘↩ gửi. ⌘S lưu.

Điểm hỏng: curl có cờ không hiểu. App liệt kê cờ đã bỏ qua.

Nghiệm thu: sau khi dán chỉ cần một phím tắt là có response.

## D. Thiếu biến, nhầm môi trường

1. Đổi sang `prod`, bấm gửi.
2. `{{token}}` chưa có ở `prod`. App không gửi, nêu tên biến thiếu và chỗ điền.
3. Môi trường `careful` thì request ghi dữ liệu phải xác nhận thêm một lần.

Nghiệm thu: server thử không nhận được kết nối nào khi còn biến thiếu.

## E. Response lớn

1. Response JSON 50 MB. Trong lúc tải thấy số byte tăng, huỷ được.
2. Tải xong thì cuộn, tìm, lọc theo đường dẫn.

Điểm hỏng: response không phải JSON, một dòng dài hàng MB, quá giới hạn bộ nhớ.

Nghiệm thu: số đo khung hình lúc cuộn ghi trong `docs/performance.md`.

## F. Lần này khác lần trước chỗ nào

1. Dải đo sâu trên response có một vạch cho mỗi lần chạy.
2. Bấm vạch cũ để xem lại. Bấm Compare để thấy dòng nào đổi.

Nghiệm thu: so được response của agent với response của mình.

## G. Đổi giao diện theo ý mình

1. Mở Themes, chọn một bản có sẵn, Duplicate.
2. Sửa màu, font, cỡ chữ. Cửa sổ đổi theo ngay. App báo cặp màu khó đọc.
3. Sửa file theme bằng editor hoặc agent thì cửa sổ cũng đổi.

Điểm hỏng: file theme sai cú pháp. App giữ theme đang dùng và báo dòng sai.

## H. Chuyển từ Postman sang

1. `doe import postman.json`.
2. Thư mục, auth, biến, body được giữ. Thứ không chuyển được thì liệt kê.

Nghiệm thu: chạy trên fixture thật của Bruno và Yaak, không có mục nào mất mà không báo.

## Lỗi và câu chữ

Lỗi nói cái gì sai và làm gì tiếp theo. Không nuốt lỗi. Thành công thì im lặng, chỉ hiện kết quả.

| Lỗi | Hiện ở đâu | Câu |
| --- | --- | --- |
| Không phân giải được host | Chỗ response | Could not find host api.local. Check the address or your VPN. |
| Từ chối kết nối | Chỗ response | Nothing is listening on localhost:8080. |
| Chứng chỉ không hợp lệ | Chỗ response | Câu của libcurl, kèm lối tắt kiểm chứng chỉ cho request này |
| Thiếu biến | Trước khi gửi | token has no value in prod. |
| File TOML sai | Danh sách và trang request | Dòng, cột, lý do của parser |
| Lưu thất bại | Trên trang request | Lý do của hệ điều hành, giữ nguyên bản đang sửa |
