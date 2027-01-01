# Limits

What Doe does not do, or does not do well yet.

## Security

- A secret shorter than 4 bytes is not masked. Masking it would hide ordinary text.
- A secret that a script encodes in its own way is not recognised in the output.
- A token taken from a response with `capture` is not tied to a host.
- A secret is tied to the name of a host, not to its port.
- An OAuth2 token or a Basic value that the server repeats in another form may be shown.
- `Set-Cookie` can be read in the history.
- Unsaved edits are kept in plain text in Doe's own folder, which only you can open. A curl pasted in the address keeps its credentials there.
- A credential typed into a script or into a plain-text body is not recognised when a file is imported.
- A plugin with `network = true` can send what it sees to anyone.
- A plugin is stopped when it takes too long, but its memory is not limited.
- On a Mac the walls around a plugin use `sandbox-exec`, which Apple calls deprecated and still ships.

## Requests

- OAuth2 is client credentials only. There is no sign-in page, no PKCE and no refresh.
- No NTLM, JWT helper or OAuth 1.
- No GraphQL explorer, WebSocket or gRPC.
- Stopping `doe send --stream` with Ctrl-C leaves no run in the history.
- `doe rm` deletes at once and has no undo. What the window deletes stays in Doe's state folder for a week.
- `doe set` drops the comments of the TOML file it changes.

## Scripts

- `pm` covers requests, responses, variables, tests and the common libraries. What is missing says so when it is called.
- Scripts run on the thread of the window, so a slow one holds it until its time is up.
- On Linux there is no `Intl`, `Temporal` or WebAssembly, and long computations are slower.

## Load tests

- Each user waits for an answer before sending again, so a slow server also gets fewer requests. There is no fixed rate of requests.
- All the load comes from this computer. What it can send is a limit too, and the result says when that was reached. On an M-series Mac that was about 6,000 requests a second, or 3,000 when half of them run a script.
- One test at a time from the window, 1 hour and 5,000 users at most.
- Plugins do not see these requests.
- There is no export to k6 or JMeter.

## The window

- A photo that stores its rotation in EXIF is drawn without it.
- Most messages that exist only on Linux are in English.
- On a Mac whose first language is Japanese, Korean or Traditional Chinese, a window switched to Simplified Chinese takes the letter shapes of the mainland at the next start.
- A line of Chinese is broken at a space, or where it reaches the edge. A comma or a full stop can begin a line.
- In a narrow font such as OpenMono, Chinese letters are not exactly two columns wide, so a table drawn with spaces does not line up.

## Linux

- It needs libcurl 7.87 or later, `secret-tool` for secrets and `bubblewrap` for plugins. Doe says which one is missing.
- A secret is at most 8191 bytes.
- Ubuntu 24.04 and later may stop `bubblewrap` with AppArmor. Plugins do not run until it is allowed.
- `doe open` shows the request in the window that is open, but cannot bring that window to the front.
- Under X11 no input method works, so Vietnamese and Chinese cannot be typed with one. Under Wayland it can.
- Chinese, Japanese and Korean letters in a window that is not in Chinese need a code font that has them. See [linux.md](linux.md).
- No screen reader, no pictures on the clipboard, no scrolling sideways.
- zenity 4.0 leaves the name of a file to save empty. The title of its window says the name.

## Windows

There is no build yet.
