curl 'http://localhost:8080/system'   -H 'Content-Type: multipart/form-data; boundary=----WebKitFormBoundaryHwsXKi4rKA6P5VBd'   --data-raw $'------WebKitFormBoundaryHwsXKi4rKA6P5VBd
Content-Disposition: form-data; name="username"

jsgj
------WebKitFormBoundaryHwsXKi4rKA6P5VBd
Content-Disposition: form-data; name="password"

654321
------WebKitFormBoundaryHwsXKi4rKA6P5VBd
Content-Disposition: form-data; name="captcha"; filename="test.xlsx"
Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet


------WebKitFormBoundaryHwsXKi4rKA6P5VBd--
'