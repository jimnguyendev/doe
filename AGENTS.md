# AGENTS.md

Doe is a native macOS API client for one developer and their agents, written in Blood 0.0.30.
Product docs are in Vietnamese in `docs/`; code, `README.md` and `DESIGN.md` are in English.

## Order of work

Jobs (`docs/1-jobs.md`), journeys (`docs/2-journeys.md`), `DESIGN.md`, then code.

- Implement one behaviour at a time, test first, through the real entry point.
- A change that touches files, HTTP, the secret store or an import format is checked against the real thing: a real server, a real file, an export made by the other product. Never a fixture typed by hand.
- A screen is done after it was opened, used and photographed. Otherwise the report says "not checked in the app".
- Fixing one place means searching for its siblings, and naming them.
- Write each design choice the request did not settle into `docs/plans/<date>-<work>-quyet-dinh.md` when it is made.
- Errors are never swallowed.
- Comments are the exception. What stays: a licence; what a system, library or protocol outside this repo forces and the code cannot show; the `///` head of a file in `app/src/components` and `app/src/blocks`, which `ui.mjs docs` prints; and one `///` on a `pub` item for a contract its signature cannot carry, such as a unit, what "" means, or what is left unmasked. Anything else becomes a better name or a test.

## Layout

| Folder | What | May use |
| --- | --- | --- |
| `core/` | Model, files, variables, checks, import, history | `std`, `toml`, `yaml` |
| `wire/` | The C shim over the system's libcurl, and news of changed files. What each system does its own way is in `mac.c` and `linux.c` | libcurl, CoreServices, zlib, brotli |
| `script/` | The JavaScript of a request: `jsc.c` on a Mac, `quickjs.c` elsewhere | JavaScriptCore, QuickJS-ng |
| `cli/` | `doe`, with the MCP server | `core`, `wire` |
| `app/` | `Doe.app` | `core`, `wire`, `ui` |
