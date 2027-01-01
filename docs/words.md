# Words in the window

English is the source. Vietnamese is in `art/words/vi.toml`, Simplified Chinese in `art/words/zh.toml`. `node tools/words.mjs` says what is missing.

## Voice

One principle: **say what happened and what to press next, in the words a developer already uses.**

| | We are | We are not |
|---|---|---|
| Plain | "Not sent yet" | "Oops, nothing here!" |
| Exact | "Redirects: 10" | "A few redirects" |
| Calm | "Deleted Orders. Undo" | "Are you absolutely sure?" |

## Rules

- A button is a verb and its object, one to four words: "Open a folder".
- An error says what is wrong, then what to do. It names the thing: the header, the file, the line.
- An empty place says what it is for and how to fill it.
- Sentence case. No exclamation mark, no "please", no "successfully".
- Never more than 20 words in a sentence.
- One thing has one name, from the table below.
- Vietnamese is written again for the same moment, not translated word by word. No "bạn" unless the sentence breaks without it.
- Chinese is written the way a developer in China says it at that moment: short, no 您, 请 only before what to do about an error, full-width punctuation, a space between Chinese and Latin letters or digits.

## Names

| English | Tiếng Việt | 简体中文 | Note |
|---|---|---|---|
| request, response | request, response | 请求，响应 | |
| header, body, params, auth, cookie, token, proxy | same | Headers, Body, Params, Auth, Cookie, Token stay as names of tabs and fields; in a sentence 请求头, 响应头, 请求体, 响应体, 参数. proxy is 代理 | |
| test, script, console | same | 测试，脚本，控制台 | |
| theme, tab, agent, workspace | same | 主题，标签页，Agent，工作区 | |
| secret | secret | 密钥 | a value kept in the Keychain of a Mac, the keyring of Linux or the Credential Manager of Windows |
| folder | thư mục | 文件夹 | |
| environment | môi trường | 环境 | |
| variable | biến | 变量 | |
| check | điều kiện | 断言 | one line such as `status == 200`; never "test", which is the JavaScript |
| run | lần chạy | 运行，in a list 记录 | one send and what came back |
| round | vòng | 轮 | once through a folder |
| load test | load test | 压测 | many users at once. In Vietnamese the English name stays, because QC says it |
| user | người dùng | 用户 | one of the callers in a load test; sends the requests in order, pauses, and begins again |
| p50, p95, p99 | same | same | 50, 95 or 99 of 100 answers took at most this |
| address | địa chỉ | 地址 | the URL box |
| send, save, delete | gửi, lưu, xoá | 发送，保存，删除 | |
| picture | ảnh | 图片 | |

Left in English on purpose: HTTP methods and reasons ("404 Not found"), code in snippets, file names, and everything a person or an agent wrote.
The terminal stays in English, because scripts and agents read it.
