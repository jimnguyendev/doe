# Words in the window

English is the source. Vietnamese is in `art/words/vi.toml`. `node tools/words.mjs` says what is missing.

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

## Names

| English | Tiếng Việt | Note |
|---|---|---|
| request, response | request, response | |
| header, body, params, auth, cookie, token, proxy | same | |
| test, script, console | same | |
| theme, tab, agent, workspace | same | |
| secret | secret | a value kept in the Keychain of a Mac, the keyring of Linux or the Credential Manager of Windows |
| folder | thư mục | |
| environment | môi trường | |
| variable | biến | |
| check | điều kiện | one line such as `status == 200`; never "test", which is the JavaScript |
| run | lần chạy | one send and what came back |
| round | vòng | once through a folder |
| load test | load test | many users at once. In Vietnamese the English name stays, because QC says it |
| user | người dùng | one of the callers in a load test; sends the requests in order, pauses, and begins again |
| p50, p95, p99 | same | 50, 95 or 99 of 100 answers took at most this |
| address | địa chỉ | the URL box |
| send, save, delete | gửi, lưu, xoá | |
| picture | ảnh | |

Left in English on purpose: HTTP methods and reasons ("404 Not found"), code in snippets, file names, and everything a person or an agent wrote.
The terminal stays in English, because scripts and agents read it.
