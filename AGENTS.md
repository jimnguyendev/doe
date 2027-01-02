# AGENTS.md

Doe is a native API client for one developer and their agents, on macOS, Linux and Windows, written in Blood 0.0.30.
Everything in the repo is in English. Vietnamese is only in `art/words/vi.toml` and Chinese in `art/words/zh.toml` and `README.zh-CN.md`, the glossary in `docs/words.md`, and test data.

## Order of work

Jobs (`docs/jobs.md`), journeys (`docs/journeys.md`), `DESIGN.md`, then code.

- Implement one behaviour at a time, test first, through the real entry point.
- A change that touches files, HTTP, the secret store or an import format is checked against the real thing: a real server, a real file, an export made by the other product. Never a fixture typed by hand.
- A screen is done after it was opened, used and photographed. Otherwise the report says "not checked in the app".
- Fixing one place means searching for its siblings, and naming them.
- Write each design choice the request did not settle into `docs/decisions.md` when it is made.
- Errors are never swallowed.
- Comments are the exception. What stays: a licence; what a system, library or protocol outside this repo forces and the code cannot show; the `///` head of a file in `app/src/components` and `app/src/blocks`, which `ui.mjs docs` prints; and one `///` on a `pub` item for a contract its signature cannot carry, such as a unit, what "" means, or what is left unmasked. Anything else becomes a better name or a test.

## Layout

| Folder | What | May use |
| --- | --- | --- |
| `core/` | Model, files, variables, checks, import, history | `std`, `toml`, `yaml` |
| `wire/` | The C shim over the system's libcurl, and news of changed files. What each system does its own way is in `mac.c`, `linux.c` and `windows.c`; `windows/` has the POSIX headers that Windows lacks | libcurl, CoreServices, zlib, brotli |
| `script/` | The JavaScript of a request: `jsc.c` on a Mac, `quickjs.c` elsewhere | JavaScriptCore, QuickJS-ng |
| `load/` | Many users at once: plan, sending, result, report | `core`, `wire`, `script` |
| `graph/` | GraphQL: queries, schemas, an example of each field | `core` |
| `proto/` | protobuf: `.proto` files, descriptors, messages to and from JSON | `core` |
| `talk/` | Conversations over WebSocket and gRPC, and asking a server for its schema | `core`, `wire`, `graph`, `proto` |
| `cli/` | `doe`, with the MCP server | all of the above |
| `art/` | Icons, pictures, words in other languages, the logo | |
| `frame/` | The title bar where Doe has to see to it | Wayland, user32 |
| `app/` | `Doe.app`. Read `app/AGENTS.md` first | all of these but `cli`, and `ui` |
| `bench/` | The measurements in `docs/performance.md` | `core` |
| `skills/doe/` | What an agent reads to use Doe. It changes with the command line | |
| `examples/` | A shop with a server, plugins, layouts | |

## Commands

```sh
export BLOOD_TOOLCHAIN=0.0.30
blood check
blood test doe.core                       # also doe.cli, doe.wire, doe.script, doe.load, doe.graph, doe.proto, doe.talk, doe.app
node tools/bundle.mjs                     # build/Doe.app and build/doe; --zip for a release
node tools/formula.mjs build/SHA256SUMS   # the Homebrew formula of a release, for jimnguyendev/homebrew-tap
node cli/e2e.mjs build/doe                # the command line against a real server
node tools/words.mjs                      # every sentence of the window has its Vietnamese and its Chinese
node app/tools/ui.mjs                     # the layers of the window; `docs` writes app/docs/parts.md
blood build doe.gallery.main -o build/gallery && build/gallery DIR    # every part and screen as pictures
node tools/testserver.mjs [PORT] [HTTPS_PORT]    # what e2e.mjs sends to; 0 takes a free port
git config core.hooksPath tools/hooks     # once for each clone: every check runs before a push, about a minute
```

The test server forwards what it is asked to, so it listens on this machine only. Stop it when you are done.
