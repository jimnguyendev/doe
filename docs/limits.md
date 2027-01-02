# Limits

What Doe does not do, or does not do well yet.

## Security

- A secret shorter than 4 bytes is not masked. Masking it would hide ordinary text.
- A secret that a script encodes in its own way is not recognised in the output.
- A token taken from a response with `capture` is not tied to a host.
- A secret is tied to the name of a host, not to its port, to `https` or to a checked certificate. A request changed by somebody else could send it to the same host in the clear. A sign-in with a browser is tied to all of them.
- A `Host` header written in a request is sent as it is. Behind a shared front, such as a CDN, it can lead a secret to another customer of the same host.
- `careful` stops an agent that uses Doe, not one that uses curl or hides what it is. [security.md](security.md) says what does.
- A token or a Basic value that the server repeats in another form may be shown.
- OAuth2 tokens, and what renews them, are in files that only you can open, not in the Keychain. A program you run can read them, and so can an agent with a shell.
- While you sign in, another program on this computer can keep the port busy, and then the browser does not get through. It cannot get the token.
- Two apps at two sign-in servers share one callback address. A dishonest server could pass off a code of the other one. Doe refuses that when the answer names a server on another host (`iss`). Not every server names itself, and two on one host are not told apart. A `redirect` of its own for each server closes the gap.
- `Set-Cookie` can be read in the history.
- Unsaved edits are kept in plain text in Doe's own folder, which only you can open. A curl pasted in the address keeps its credentials there.
- A credential typed into a script or into a plain-text body is not recognised when a file is imported.
- A plugin with `network = true` can send what it sees to anyone.
- A plugin is stopped when it takes too long, but its memory is not limited.
- On a Mac the walls around a plugin use `sandbox-exec`, which Apple calls deprecated and still ships.

## Requests

- The browser you sign in with has to run on the same computer as Doe. Over SSH, forward the port first: `ssh -L 4977:127.0.0.1:4977 HOST`.
- An API that accepts only `https` callbacks cannot be signed in to. Neither can one that answers with a form instead of an address (`response_mode=form_post`).
- A server that signs you in on one host and names itself by another, such as `login.example.com` and `issuer.example.com`, is refused.
- `doe logout` forgets the token on this computer. It does not tell the API, where the token stays good until it runs out.
- Two Does that renew the same sign-in at the same moment may both use its refresh token. An API that takes this for theft ends the sign-in, and you sign in again.
- No JWT helper and no OAuth 1.
- Cookies are kept and sent, but there is no page to look at them. A proxy and an own authority are set for each request, not once for all.
- Stopping `doe send --stream` with Ctrl-C leaves no run in the history.
- `doe rm` deletes at once and has no undo. What the window deletes stays in Doe's state folder for a week.
- `doe set` drops the comments of the TOML file it changes.

## WebSocket and gRPC

- One message is 64 MB at most. When more than 64 MB wait to be read, the conversation ends and says so.
- The window and the history keep the last 20,000 messages, or the last 64 MB of them, and count the rest.
- A conversation that nobody sits at ends after a minute, or after 5 seconds of silence. This holds for `doe send`, `doe run`, an agent and a folder run in the window. `--for`, `--quiet` and `--count` change it for `doe send`.
- Digest, NTLM and AWS logins work for HTTP only.
- A conversation that broke is not taken up again by itself.
- gRPC speaks protobuf. There is no gRPC-Web and no compression of what is sent.
- With libcurl before 8.5 the last message may be lost when a WebSocket server closes at once after it.
- GraphQL subscriptions use `graphql-transport-ws`, and not the older `graphql-ws`.
- A load test sends HTTP only.
- WebSocket and gRPC requests of Insomnia and Bruno are not imported. The import names them.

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

## New versions

- From the window and with `doe update` Doe replaces itself on a Mac and on Linux. With Homebrew and on Windows it shows the line to run.
- The download is checked against the sums of the same release. Nothing is signed by a key of ours, so whoever could change the release could change both.
- When an update fails, the reason of the installer is in English.
- 0.3.0 and older do not look for a new version. Run the line from the [README](../README.md#install) once more there.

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

- Plugins do not run. There are no walls to put around them yet, so Doe refuses and says so. A request that a plugin has to see is not sent. Packs with layouts and themes work.
- A secret is at most 8191 bytes.
- Client certificates do not work, and a request with one is not sent. The TLS of Windows reads no `.pem` pair, and it refuses the key that libcurl loads from a `.p12` file.
- A Digest or NTLM login needs a user. Without one Windows would use your own account.
- Modes such as 600 do not exist there. Doe's files are closed to other people because of the folder they are in, so a `DOE_STATE` elsewhere is as open as that folder.
- The names `con`, `prn`, `aux`, `nul`, `com1` to `com9` and `lpt1` to `lpt9` cannot be the id of a request. A workspace from a Mac that has one cannot be checked out.
- A folder above an open workspace cannot be renamed while Doe is open.
- The window looks for answers by the clock, 30 times a second while a request is on its way and 4 times a second otherwise.
- `doe open` shows the request in the window that is open, but cannot bring that window to the front.
- There is no `Intl`, `Temporal` or WebAssembly in scripts, and long computations are slower.
- There is no build for ARM, and the programs are not signed.
