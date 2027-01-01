# Performance

Measured on 1 January 2027 on a MacBook Pro with an M1 Max and macOS 27.3, with the release build of 0.1.0, and of 0.2.0 where messages and themes are named. Each number is the middle one of three runs. The servers ran on the same Mac.

## Large responses

`lay` is what the window does with a body: find every line of the formatted view, without writing the formatted text. Memory is the whole process.

| Body | Lines | Laid out | Word that is not there | Memory | Memory to only read the file |
| --- | --- | --- | --- | --- | --- |
| 1 MB of orders | 89,185 | 1.5 ms | 0.1 ms | 3 MB | 3 MB |
| 10 MB of orders | 888,872 | 14 ms | 0.9 ms | 12 MB | 12 MB |
| 100 MB of orders | 8,860,444 | 136 ms | 9 ms | 107 MB | 102 MB |
| 20 MB of one JSON Schema | 2,161,769 | 24 ms | 2 ms | 22 MB | 22 MB |

The formatted view costs 5% on top of the body, because Doe keeps where the lines are and not the lines.

Closing the whole 100 MB document takes 50 µs. Closing all of its parts at once takes 0.21 s.

```sh
mkdir /tmp/big
node bench/json.mjs orders 100 > /tmp/big/orders.json
node bench/json.mjs schema 20 > /tmp/big/schema.json
blood build doe.bench.main -o build/bench --release
/usr/bin/time -l build/bench lay /tmp/big/orders.json
/usr/bin/time -l build/bench fold /tmp/big/orders.json
```

## Sending from the terminal

`doe send` keeps the response in the history, runs the checks and writes the body to a file.

| Body | Time | Memory |
| --- | --- | --- |
| 1 MB | 0.01 s | 10 MB |
| 10 MB | 0.02 s | 19 MB |
| 100 MB | 0.16 s | 109 MB |
| 20 MB of JSON Schema | 0.03 s | 29 MB |

`curl` takes 0.05 s and 3 MB for the 100 MB, and keeps nothing.

`doe ls` and `doe history` are done in less than 10 ms and use 6 MB.

```sh
python3 -m http.server 4711 --bind 127.0.0.1 --directory /tmp/big
doe new big http://127.0.0.1:4711/orders.json
/usr/bin/time -l doe send big -o /dev/null
```

## The window

| | |
| --- | --- |
| Memory with a workspace of 10 requests open, in Silver Doe, which has pictures | 73 to 96 MB after 0.2.0 |
| The same in the theme Night, in 0.1.0 | 78 MB |
| 200,000 messages over a WebSocket | 3.2 s, 153 MB at most |
| Processor time in 20 s without input | 0.01 s |
| Size of the app, with its fonts and the command line | 17 MB |

About half of the memory is the GPU's, for the surface of the window. Each surface is 16 MB at this size. The window has two or three of them, depending on how closely its first pictures follow each other. Three is the most, so that scrolling stays smooth at 120 Hz.

```sh
footprint $(pgrep DoeApp)
```

From pressing Send until the response is drawn, with the time on the way from a server on the same Mac. The middle one of six, with the build after 0.2.0. The screen shows it at its next refresh, which is not in the number.

| Body | Received | Drawn |
| --- | --- | --- |
| 1 MB of orders | 3 ms | 17 ms |
| 10 MB of orders | 9 ms | 51 ms |
| 50 MB of orders | 37 ms | 156 ms |

The first response after the start takes about 20 ms more, for letters that were not drawn before.

## Beside other clients

On 1 January 2027, on the same Mac. All processes of an app are counted, with `footprint`. Every app showed what it shows on a first start, except that Doe had a workspace open.

Just opened, 30 seconds later:

| | Memory, three starts |
| --- | --- |
| GetCat 1.8.0 | 103, 49 and 50 MB |
| Doe after 0.2.0, in Silver Doe, the theme it starts with | 73, 73 and 73 MB |
| Doe 0.2.0, in Silver Doe | 93, 94 and 94 MB |
| Doe 0.1.0 | 77, 77 and 75 MB |
| Yaak 2026.9.1 | 271 and 283 MB, the third start did not open |
| Postman 12.42.3, without an account | 450, 417 and 433 MB |

The screen was locked for most of these. macOS then says that a window is covered, and GetCat draws it once and keeps one surface. Opened in front of a person, in turns, 20 seconds later:

| | Memory, three starts |
| --- | --- |
| GetCat 1.8.0 | 74, 78 and 74 MB |
| Doe after 0.2.0, in Silver Doe | 96, 77 and 93 MB |

The difference is the third surface. GetCat says about 73 MB itself.

Then one request for a file of orders, as JSON, and the body on the screen. The first number is the most that was seen, the second what was left 8 seconds later.

| | 1 MB | 10 MB | 50 MB |
| --- | --- | --- | --- |
| Doe 0.2.0, in Silver Doe | 106 and 99 MB | 130 and 122 MB | 183 and 183 MB |
| Doe 0.1.0 | 117 and 111 MB | 132 and 126 MB | 175 and 169 MB |
| GetCat 1.8.0, as it comes | | | 151 MB |
| GetCat 1.8.0, after pressing Pretty | | | 209 and 169 MB |
| Postman 12.42.3 | 926 and 666 MB | 2403 and 2403 MB | 4373 and 3425 MB |

Postman was started three times for each size and the middle one is here. Doe and GetCat were started once for each.

What is on the screen is not the same. Above 5 MB GetCat shows plain text, on one line until Pretty is pressed, without colours and without folding. Doe and Postman show colours and folding at 50 MB.

GetCat is the smallest one with nothing open. Doe is the smallest one with a large response formatted.

## Load tests

From one process on one core, against a Node server on the same Mac.

| Users | What each of them repeats | Requests a second | p95 |
| --- | --- | --- | --- |
| 300 | One request without a script | 6,447 | 13 ms |
| 300 | Two requests, one of them with two JavaScript tests | 2,869 | 62 ms |
| 50 | The same two | 2,094 | 2.2 ms |

All of them pause for 20 ms after each answer. In the second row Doe used 91% of a core and says so in the result: the real times may be shorter.

```sh
node examples/shop/server.mjs
cd examples/shop
doe load 1-sign-in/1-get-token 2-orders/1-create 2-orders/2-list --users 300 --for 15s --pause 20ms
doe load 1-sign-in/1-get-token 2-orders/1-create 2-orders/2-list --users 300 --for 15s --pause 20ms --once 2-orders/1-create
```
