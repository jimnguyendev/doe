# This folder is how Doe looks and what it can do

Doe writes this file. Edits here are overwritten; put lasting notes in `AGENTS.local.md`, which
Doe never touches. Read that file too when it is there.

Doe is a native API client. Its window follows these files while it runs: save one and the window
changes. When someone asks for "the list on the right", "a darker theme" or "show me the time zone of
each date", you do it here. Requests are not here. They are TOML files in the person's workspace.

| File | What it decides |
| --- | --- |
| `look.toml` | The layout, the theme and the plugins in use |
| `layouts/NAME.toml` | One arrangement of the window |
| `themes/NAME.toml` | Colours and fonts |
| `plugins/ID/plugin.toml` | A plugin: a small program beside its own files |
| `installed.json` | What `doe add` put here. Leave it alone |

Names are lower-case letters, digits and dashes. A file with a mistake is not used: Doe keeps the
last good version and shows the line that is wrong.

## look.toml

    layout = "side-by-side"   # side-by-side and stream come with Doe, or a file in layouts
    theme = "silver-doe"      # silver-doe, night, day, opencode, tokyo-night, catppuccin, gruvbox, rose-pine, sakura, jade-night and misty-peaks, or a file in themes
    plugins = ["human-times"] # in the order they run
    font = "Inter"            # over the font of the theme; "system" is the system's. Leave out to follow the theme
    code_font = "JetBrains Mono"
    zoom = 1                  # points added to every size, -3 to 8
    line_height = 180         # of code and answers, in percent of the text, 120 to 240
    radius = 4                # of the corners, 0 to 20

## A layout

    name = "Mine"
    kind = "side-by-side"  # the request beside its response, or "stream": runs in one column
    side = "left"      # the list of requests: left, right or hidden
    side_w = 248       # 160 to 480
    split = 40         # the request's share of the width in percent, 20 to 80
    header_h = 44      # height of the row above the response, 0 to 400
    parts = ["notes", "query", "headers", "auth", "body", "expect", "capture", "options"]
    panels = ["latency-budget"]  # plugins whose panel is shown

To change a layout that comes with Doe, copy its text from above into `layouts/mine.toml`, change
it, and put `layout = "mine"` in `look.toml`.

## A theme

    name = "Mine"
    dark = false       # what is left out comes from Day, or from Night when this is true
    [colors]           # chrome, panel, raise, ink, go, on_go, live, good, bad, warn, key, string, number, word
    go = "#0066cc"     # Send
    [shape]
    radius = 10        # 0 to 20
    [fonts]
    interface = ""     # "" is the system font, "OpenMono" is inside Doe
    mono = "JetBrains Mono"
    size = 13
    mono_size = 12
    line_height = 160  # of code and answers, in percent of the text, 120 to 240

Text needs a contrast of 4.5:1 on its background. Doe lists the pairs that have less.

## A plugin

A plugin is any program that reads one JSON object per line on stdin and writes one per line on
stdout. It starts when it is first needed and stays running.

`plugins/status-words/plugin.toml`:

    id = "status-words"             # the same as the folder's name
    name = "Status words"
    version = "0.1.0"
    about = "Explains order states, and keeps DELETE away from one server"
    run = ["node", "main.js"]       # the program and its arguments; never a shell line
    hooks = ["annotate", "before_send", "panel", "command"]
    network = false                 # true only when it must reach the network itself
    secrets = false                 # true only when it must see tokens and passwords

    [[commands]]                    # needed when hooks has "command"
    id = "copy-state"
    title = "Copy the state"

`plugins/status-words/main.js`:

    const WORDS = { pending: 'not paid yet', held: 'waiting for a person' }
    let state = null

    const answers = {
      // body is the response as it is shown. Lines count from 1.
      annotate({ run, body }) {
        const notes = []
        body.split('\n').forEach((line, i) => {
          const found = line.match(/"state": "(\w+)"/)
          if (!found) return
          state = found[1]
          if (WORDS[state]) notes.push({ line: i + 1, text: WORDS[state] })
        })
        return { notes }
      },
      // Answer with the request, or with what changed in it, or with why it must not be sent.
      before_send({ request }) {
        if (request.method === 'DELETE' && request.url.includes('://api.shop.example/')) {
          return { stop: 'Nobody deletes on the live shop from here.' }
        }
        return { request: { headers: [...request.headers, { name: 'X-Client', value: 'doe' }] } }
      },
      panel({ run }) {
        return { panel: { type: 'col', items: [
          { type: 'text', text: `${run.timing.total} ms`, tone: run.status < 400 ? 'good' : 'bad' },
          { type: 'button', label: 'Forget the state', event: 'forget' },
        ] } }
      },
      // A button or a field of the panel. Answer with a new panel, or with {} for no change.
      event({ name, value }) {
        if (name === 'forget') state = null
        return {}
      },
      command({ command, run, request }) {
        return state ? { copy: state } : { say: 'This response has no state.' }
      },
    }

    require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
      const call = JSON.parse(line)
      console.log(JSON.stringify({ id: call.id, ...answers[call.call](call) }))
    })

### What comes in

Every call has `id` and `call`; the answer repeats `id`.

- `run`: `request`, `env`, `method`, `url`, `status`, `error`, `mime`, `size`, `at_ms`, `request_head`,
  `response_head`, `checks` (`text`, `ok`, `got`), and `timing` in milliseconds from the start: `dns`,
  `tcp`, `tls`, `sent`, `first`, `total`. A phase that did not happen is 0.
- `request`: `id`, `method`, `url`, `headers` and `query` as lists of `{name, value, on}`, and `body`
  with a `type`: `none`, `json` and `text` (`text`), `form` (`fields`), `graphql` (`query`,
  `variables`), `multipart` or `file`. In `before_send` the variables are filled in and the query is
  part of `url`. In `panel` and `command` it is the request as written, with its `{{names}}`.

### What goes out

- `annotate`: `{notes: [{line, text}]}`. Later than 300 ms means no notes this time.
- `before_send`: `{request}` or `{stop: "why"}`. No answer in 5 seconds, a crash or bad JSON means the
  request is not sent. You may change the path and query of `url`, `headers`, and a body without
  files. You may not change the server, the method, the login, or headers such as `Host`.
- `panel` and `event`: `{panel: NODE}`. At most 500 nodes, 20 deep, 64 KB.
- `command`: one of `{copy: text}`, `{say: text}`, `{open: "https://…"}`, or `{request}`, which is put
  in the editor and not sent.

Nodes: `{type: "text", text, tone}` with the tones `ink`, `quiet`, `good` and `bad`; `{type: "row",
items}`; `{type: "col", items}`; `{type: "button", label, event}`; `{type: "field", label, value,
event}`; `{type: "bars", values, labels}`; `{type: "line", values}`; `{type: "space"}`.

### What a plugin can and cannot do

It runs in a sandbox. It reads the system, its interpreter and its own folder. It writes only in
`$HOME`, which is a folder of its own and not the person's. It cannot read the workspace, the real
home folder or the stored secrets, cannot start another program, and has no network unless `network = true`. Without `secrets = true`
known tokens and passwords arrive as `••••`; leave those values as they are and Doe puts the real
ones back. There is no `npm install`: use the standard library, or ship the files.

Only answers go to stdout. Write messages for yourself to stderr; read them with
`doe plugin log ID`.

The person approves a plugin once. Any change to its files asks again, so finish the plugin, then
tell them what it does and that Doe will ask. They approve with `doe plugin approve ID` and switch it
on with `doe plugin on ID`; `doe plugin` lists them and `doe plugin log ID` shows stderr.

To try one without the window:

    printf '%s\n' '{"id":1,"call":"annotate","run":{},"body":"{\n  \"state\": \"held\"\n}"}' | node main.js

## Sharing

`doe add OWNER/REPO` takes a repository with `plugin.toml` at its root, or with any of `look.toml`,
`layouts/`, `themes/` and `plugins/`. The .jpg and .png pictures a theme names go with it. `doe share DIR`
writes such a folder from the look in use. Files whose names start with a dot are left out, links are refused.
