<div align="center">

<img src="art/brand/doe-icon.svg" width="88" alt="">

# Doe

**An API client for you and your coding agent.**

No account. No browser inside. 17 MB.

One folder of text files. You open it in a native window, your agent uses it from the terminal, and both of you see every request.

English · [简体中文](README.zh-CN.md)

[Website](https://jimnguyendev.github.io/doe/) · [Install](#install) · [Beside Postman](#beside-postman) · [For agents](#your-agent-works-in-the-same-place) · [Themes](#make-it-yours) · [What is missing](#what-is-missing)

![Doe with an order that an agent created, in the theme Silver Doe](docs/pictures/window.jpg)

</div>

## Beside Postman

![Most memory used while a response is shown. With 50 MB of JSON: Doe 183 MB, Postman 4.4 GB](docs/pictures/memory.svg)

| | Doe | Postman |
| --- | --- | --- |
| Without an account | Everything | "You can use the Lightweight API Client to send requests and view the responses. But that'll be all." |
| The app on your disk | 17 MB | 479 MB |
| Where a collection lives | Text files in your repository | Their cloud, or YAML files with Native Git |
| A folder that runs once for each row of a CSV | Free | From $9 a month |
| The result of a run, saved from the window | Free | From $9 a month |
| A 50 MB response | Formatted, in colour, with parts to fold and a search | The same, with 24 times the memory |

Your collections, environments and `pm` scripts come along: `doe import shop.postman_collection.json`.

Stay with Postman for what Doe does not have: mock servers, monitors, published documentation, and roles in a team.

Measured on 1 January 2027 with Postman 12.42.3, and prices from [their page](https://www.postman.com/pricing/) that day. [How, and where Doe is not the smallest](docs/performance.md#beside-other-clients)

## Install

On a Mac with Apple silicon and macOS 15 or later, or on [Linux](docs/linux.md) with glibc 2.38 or later, with [Homebrew](https://brew.sh):

```sh
brew install jimnguyendev/tap/doe
```

or without it:

```sh
curl -fsSL https://raw.githubusercontent.com/jimnguyendev/doe/main/install.sh | sh
```

The second one checks the download, puts `Doe.app` in Applications and the command `doe` in `~/.local/bin`, and does not ask for sudo. The Mac app is not notarized by Apple yet, so a zip downloaded with a browser is stopped by macOS. These two ways are not.

On [Windows](docs/windows.md) 10 or 11, in PowerShell. It is new there, and plugins do not run yet:

```powershell
irm https://raw.githubusercontent.com/jimnguyendev/doe/main/install.ps1 | iex
```

Doe looks for a new version only after you said it may, and installs one only when you press Update or run `doe update`. With Homebrew and on Windows it shows the line to run.

## Start

Coming from Postman, Insomnia or Bruno, or with a curl command on the clipboard:

```sh
mkdir api && cd api && doe init
doe import ~/Downloads/shop.postman_collection.json
doe import "curl https://api.example.com/users -H 'Accept: application/json'"
doe open
```

OpenAPI, HAR and `.http` files work too. In the window, paste a curl command into the address box.

To look around first, there is a small shop to play with:

```sh
git clone https://github.com/jimnguyendev/doe && cd doe
node examples/shop/server.mjs &
doe open -w examples/shop
```

## One request is one file

```toml
# orders/create.toml
method = "POST"
url = "{{base}}/orders"
expect = ["status == 201", "json.id exists"]

[body]
type = "json"
text = '''
{ "sku": "TEE-BLK-M", "quantity": 2 }
'''

[capture]
order_id = "json.id"
```

It lives in your repository, next to the code it calls. A change to an endpoint and the change to its request are in the same pull request. There is no account and no cloud.

For an API where you sign in on a web page (OAuth2), press Send. The browser opens, and the request goes out once you have signed in. In the terminal it is `doe login ID`.

## Your agent works in the same place

```sh
claude mcp add doe -- doe mcp          # as an MCP server
npx skills add jimnguyendev/doe        # or as a skill that uses the command line
```

What the agent makes shows up in your window while you watch, and every run says who sent it. The agent gets short answers: the status, what failed, and the part of the body it asks for.

It does not get your secrets. They stay in the Keychain, and it sees `••••`. A secret goes only to a host you sent it to yourself. In an environment you call careful, `doe` takes no write from an agent. It shows you the request, and you press Send. [security.md](docs/security.md) lists each rule, the test that holds it, and what Doe cannot stop. Found a hole? [Report it privately](SECURITY.md).

## Tests, in lines or in JavaScript

A check is one line, such as `json.items[0].price < 300000`. For more, scripts use the `pm` API that testers know from Postman, and imported scripts keep working.

```js
pm.test('the voucher is taken off', () => {
  pm.expect(pm.response.json().total).to.eql(618300)
})
```

`doe run orders --data users.csv --report result.xml` runs a folder once for each row and writes JUnit for your CI.

## WebSocket, gRPC and GraphQL too

![A WebSocket in Doe: what was said, what came back, and the next message being typed](docs/pictures/talk.jpg)

A conversation is a file like any other request, with its opening messages, its checks and its history. 200,000 messages in 3 seconds do not stop the window.

For GraphQL and gRPC the window asks the server what it can do. Tick a field and it is in the query, pick a method and an example of its message is written for you. Without reflection, gRPC is read from your `.proto` files. In the terminal it is `doe schema ID`, and `doe schema openapi.yaml` explains one operation of a REST API without importing the rest.

![The schema of a GraphQL server as a tree, with the fields of the query ticked](docs/pictures/schema.jpg)

## Load tests, without another tool

Right-click a folder, choose Load test. The requests and tests you already have are sent by many users at once, each with their own login.

![300 users climbing over 40 seconds, p95 below the line that is allowed](docs/pictures/load.jpg)

It answers pass or fail, and Find the limit says how many users the server holds. From the terminal it is `doe load orders --users 300 --p95 300ms`, which ends with an error when it does not pass. Only load a server you are allowed to load: Doe asks before it sends this to another computer.

## Made for the one who waits for the answer

- A 100 MB response is laid out in 0.14 s, and the formatted view adds 5 MB to it. There is no browser inside. [How it was measured](docs/performance.md)
- Laravel's `dd()` and `dump()` are shown as values, not as a page of HTML.
- Compare shows what changed since the last time you sent it.
- Beautify, fold, find, and select any part of a response to copy it.
- English, Vietnamese and Simplified Chinese. Any font, size, line height and roundness.

## Make it yours

![Six of the themes that come with Doe, Silver Doe first](docs/pictures/themes.jpg)

Eleven themes come with Doe. The first is Silver Doe, a white doe in a dark wood. Another one is a picture away, and then it is in Settings with the rest:

```sh
doe theme new Sky --picture sky.jpg --top
```

Pass on the look you are using, or take somebody else's:

```sh
doe share ./my-look        # a folder to push to GitHub
doe add you/my-look        # how somebody else gets it
```

Plugins travel the same way. A plugin is any program that reads and writes lines of JSON. It runs inside a sandbox, without your files and without the network unless you agree to it. There are four in [examples/plugins](examples/plugins).

## What is missing

No page to look at cookies. On Windows, no plugins yet. [limits.md](docs/limits.md) has the whole list and [roadmap.md](docs/roadmap.md) what comes next. If one of them keeps you from moving, [open an issue](https://github.com/jimnguyendev/doe/issues) and say what you need it for.

## Build it

With [Blood](https://github.com/anomalyco/blood) 0.0.30 and Node 18 or later:

```sh
node tools/bundle.mjs      # build/Doe.app and build/doe
blood test doe.core        # also doe.cli, doe.wire, doe.script, doe.load, doe.graph, doe.proto, doe.talk, doe.app
node cli/e2e.mjs build/doe
```

[AGENTS.md](AGENTS.md) says how the code is arranged and [docs/decisions.md](docs/decisions.md) why. [Why I made it, and the name](docs/blog/why-doe.md).

Apache 2.0
