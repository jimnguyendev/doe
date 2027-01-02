# Decisions

What was chosen, what else was possible, and why. Add a row when a change settles something the request did not.

## The product

| Chosen | Instead of | Why |
| --- | --- | --- |
| The name Doe, the command `doe` | Fathom, Plumb, Leadline | Short, and easy to say in any language |
| A white doe that glows, in a dark forest | A brown one | The doe [the name comes from](blog/why-doe.md) is made of light |
| One TOML file for each request | YAML, a format of our own, one large JSON file | `'''` keeps a JSON body as it is, an agent writes it right the first time, and a diff in Git can be read |
| The id of a request is the path of its file | A UUID | An agent can type it without looking it up. Renaming the file renames the request |
| Two programs, `doe` and `Doe.app` | One binary | The command line does not load AppKit and Metal, so it starts at once |
| A person and an agent meet in files | A daemon, a socket | No process to keep alive. The command line works with the app closed |
| The system's libcurl, through a C shim | Blood's `pkg/http` | `pkg/http` says its TLS is not audited. libcurl has proxies, digest, SigV4 and the time of each step |
| Blood's `pkg/ui`, drawn on the GPU | SwiftUI, a web view | One language for everything, and no browser inside |
| A missing variable stops the request | Sending `{{name}}` as it stands | Nothing half filled in reaches a server |
| A check is one line, `json.id exists` | A table with three boxes | A person and an agent write the same thing. JavaScript is there for the rest |
| English, Vietnamese and Simplified Chinese in the window, English in the terminal | Translating both | Scripts and agents read the terminal |
| A system in Traditional Chinese starts in English, as one in any language Doe lacks | Starting it in Simplified Chinese | People in Taiwan and Hong Kong read other words and other letters. They can choose Simplified Chinese themselves |
| On Linux a window in Chinese takes a font of the computer that has Chinese letters, for both text and code | Bundling a Han font; drawing boxes | The toolkit falls back to one font there, and that one has no Han. A bundled one is 16 MB or more. Without such a font the window stays in English and says which package to install |
| The response is measured with the width of each kind of character | One width times the number of characters | A Chinese character is not as wide as two Latin ones in most fonts |

## Secrets

| Chosen | Instead of | Why |
| --- | --- | --- |
| The system's secret store. Files hold names only | An encrypted file | No extra key to look after |
| A secret goes only to a host the person sent it to or allowed | To any address in the request | A request changed by somebody else could send a token anywhere |
| In a careful environment an agent cannot make Doe ask for a token at an address where the person never got one | Letting it, as it is no request of the workspace | It is a POST with the client secret |
| Credentials in an imported file become `{{token}}`, `{{password}}`, with the command that sets them | Writing them and warning | Request files live in Git |
| An OpenAPI import is left alone | The same rule | Its values are examples from documentation |
| Deleting an environment holds its secrets in memory until the undo is gone | Keeping them in the store | Gone means gone, and a slip can still be undone |

## Signing in with a browser

| Chosen | Instead of | Why |
| --- | --- | --- |
| A sign-in belongs to its app, the host where the person signed in and the environment, and goes to the hosts they signed in for. Another host is asked about | Trusting any request with the same client | An app often has no secret, so the rule for secrets never asks. A changed request could take the token, or the code, to another host |
| The place of a token is the host with its port, and says `http://`, `unverified-https://` or `ca-…-https://` when the way there is open or somebody else vouches for it | The host alone, as for secrets | A token is made by a server and goes to few places, so asking once more costs little |
| A question before the browser opens, only when the token goes further than the server of the page | Always, or never | Most requests for a first sign-in are fine, and a page of a known company says nothing of where the token goes |
| `localhost` listens on `127.0.0.1` and `::1`, and fails when either is taken | `127.0.0.1` only | A browser may pick either. Another program on the free one would be given the code |
| Before it listens, Doe tries to connect to the port | Relying on the system to refuse | A Mac lets Doe take the port next to a program that listens on every address, and the callers of that program would come to Doe |
| A page in the browser before the code is traded | After | The port closes sooner, and the page cannot say anything that turns out wrong. Doe says what came of it |
| The wait goes on after a wrong callback | Ending it | Any page in any browser can call the port, and could end every sign-in |
| Nothing waits inside: whoever signs in calls `step` | A thread with a listener | The window and the terminal cancel in the same way, and nothing can hang |
| The wait is 5 minutes | Longer | Enough for a password and a second factor. Starting again costs one command |
| A kept sign-in does not depend on the client secret or the callback address | Part of its name, as for other tokens | Changing either does not undo what the person did |
| A token without `expires_in` is used until the API answers 401 | 5 minutes, as for other tokens | Nobody can be asked to sign in every 5 minutes |
| A refused renewal first looks whether another Doe renewed it, then says "Sign in again" | Saying so at once | Refresh tokens are often good for one use, and the window and the terminal share them |
| A wrong client, or a token server in trouble, keeps the sign-in | Forgetting it | Signing in again would not help |
| Without a token from another Doe within 1.5 s the sign-in is forgotten | At once | The one that was first may still be writing it down |
| In the window Send starts the sign-in and then sends | An error that says to sign in | One press is enough |
| The Auth tab hides the fields that a sign-in with a browser does not use, unless they hold something | Showing all of OAuth2 | Nobody has to wonder whether a user and a password belong there |
| A `token_url` without a scheme gets `https` | libcurl's guess, which is `http` | The client secret goes there |
| An agent cannot sign out either | Letting it | Only the person can undo that |
| `doe login` sends nothing but the sign-in, runs no script and asks only for the values that the host and the auth need | Planning the whole request | A value captured from an earlier response may be missing until somebody is signed in |
| A client id may be in the address although it is marked as a secret | Refusing | OAuth2 puts it there, and Bruno marks it as one |
| An import never takes the callback address of the other product | Keeping it | It leads to that product, or to a page of its maker |
| On Windows the terminal opens the browser through `rundll32 url.dll` | The call of the window | The call belongs to pkg/ui, which the command line does not carry |

## Files and order

| Chosen | Instead of | Why |
| --- | --- | --- |
| `order = [...]` in `folder.toml`, one name on a line | `seq = 3` in every request | Moving one request changes one file. Two branches that each add a request do not collide |
| A name that is not listed comes last, by the alphabet | An error | A file added by hand needs to know nothing about `order` |
| A listed name without a file is skipped | An error | The workspace still opens after a merge that deleted it |
| An import writes `order` only when it differs from the alphabet | Always | Fewer files |
| `:id` takes its value from `[path]`, and nothing is sent without one | Using the variable `id` by itself | The same as Postman. `id = "{{id}}"` uses a variable, and an import writes that line |
| `.` and `..` are refused as a path value | Encoding them as `%2E` | libcurl and servers still read `%2E%2E` as one level up |
| Made-up emails, phone numbers and addresses come from ranges kept for examples | Any value | They can never belong to a real person |
| Deleting in the window moves the files to Doe's state folder for a week | Deleting them at once, the system's Trash | Undo brings back every file that was in the folder, also the ones Doe does not know. `doe rm` has no undo and deletes at once |
| A request file that cannot be read is never written over | Writing the version in memory | Somebody is halfway through an edit, or Git left its marks there. Saving would lose both sides |

## What was sent (`--sent`)

- Headers are the ones libcurl wrote to the socket, not rebuilt from the file. After a redirect they are those of the last request.
- The body is kept in history with secrets masked, cut at 16 KB. A file is kept as `@path`.
- Lines start with `> `, like `curl -v`. With `--pick` they go to stderr, so stdout holds only the value.

## Import

| Chosen | Instead of | Why |
| --- | --- | --- |
| Scripts from Bruno, Insomnia and JetBrains are rewritten to `pm`, and what has no equal is reported | Imitating their objects | After the import it is a Doe script that can be read and changed |
| A HAR loses pictures, styles, scripts, pages, OPTIONS, cookies and the browser's own headers | Keeping everything | A page has hundreds of requests and a few of them are the API |
| `{{login.response.body.$.token}}` in a `.http` file becomes a capture in `login` | Reporting it as not supported | Doe has captures, and it is the only way those files join requests |
| The window and the command line import through the same code | One each | The window used to lose the variables of a collection |

## One operation out of an OpenAPI file

| Chosen | Instead of | Why |
| --- | --- | --- |
| A name that ends in .json, .yaml or .yml is a file, and needs no workspace | Looking at whether it exists | A request id has no extension, and a missing file is said as a missing file |
| The MCP tool takes the path in `id` | A new field | The tool does one thing with it, and the answer says what it was |
| The request holds required body fields, or the example of the file when it is under 1500 bytes | Every field, as the import writes | Made-up values for optional fields are refused by real servers, and run to thousands of lines |
| Every required field is printed, also below required objects. Optional ones stop at 80 in a body and 30 in a response | Cutting the list at 80 lines | A missing required field is a failed call |
| Below an optional object only its required fields | All of them | One operation of a large API would print thousands of lines. `--full` has them |
| A response is one level deep | Its whole shape | It is for reading the answer, and the answer itself comes with the first send |
| An object in a form is `name[key]` when the file says deepObject, else JSON. Also in an import | An empty field | Stripe takes only the first, and an empty field lost the value |
| Where the file never mentions a login, the request inherits the one of its folder. Also in an import | No login | GitHub publishes such a file, and most of its operations need a token |
| An operation with a server of its own has that address in its request. Also in an import | `{{base}}` for all | Uploads often go to another host, and with `{{base}}` they fail |
| `--json` gives every operation, uncut | The same cut as text | It is read by a program |

## Packs and plugins

| Chosen | Instead of | Why |
| --- | --- | --- |
| Adding a pack takes its layout and theme, and keeps the plugins that are on | Replacing the list | A stranger's look must not switch off a plugin that blocks requests |
| A plugin named by a pack that does not contain it stays off | Switching it on | Nobody has seen what it runs |
| A plugin that is on and broken stops the request | Skipping it | It may have been the one that checks requests |
| Pictures are listed before they are accepted: .jpg and .png, 8 MB at most | Part of the theme | The person sees what will be written |
| An agent needs `--yes` | Asking on stdin | It was the same as writing to a `careful` environment, where the yes of an agent no longer counts |

## Agents

| Chosen | Instead of | Why |
| --- | --- | --- |
| A load test that nobody agreed to stays on this computer, also after a redirect | Following redirects, or none at all | A page on localhost could send every user of the test to another server |
| Only the person sends a write in a careful environment. The agent shows it with `doe open ID -e ENV` | `confirm: true` over MCP and `--yes` from an agent | An agent could say yes without asking anybody, and the README said it could not |
| The person presses the Send that is there | A list of writes waiting for approval | The request is a file, so the window can show it as it is. Nothing new to learn or to keep |
| The same for approving a plugin, or adding a pack with one | `--yes` from an agent | A plugin may ask for secrets and the network, so an agent could have given itself both |
| The same for a load test against another computer | Letting `--yes` pass there | It can take down a server that others use |
| Asking a GraphQL server for its schema counts as a write there, from an agent | Letting it through | It is a POST to an address the agent wrote |
| Every answer to an agent names its run | The history alone | The person can be shown that very answer, and not the newest one |

## Load tests

| Chosen | Instead of | Why |
| --- | --- | --- |
| Inside Doe, with the requests that are there | Export to k6 | A tester who has the requests should not have to write them again in another language |
| The window starts `doe load` and reads its report | Sending from the window | The window stays smooth, and both give the same numbers. An agent's test shows up in the window for free |
| Four courses by name: steady, climb, spike, find the limit | A table of stages | Each answers a question that people ask. A table has to be learnt first |
| Passes or fails by p95 and by the share that failed | Only numbers | A tester has to answer yes or no |
| p95, with one line that says what it is | The average | An average hides the slow ones |
| A request that keeps a token goes out once per user | Every round | Real people sign in once |
| A bar offers the login when a folder needs a token from outside | A test that fails at once | This is the first thing that goes wrong |
| Asks before it loads a server that is not this computer | Starting at once | It can take a shared server down |
| One test at a time | Several | They would spoil each other's numbers |
| `--var`, a CSV file and a script can change where a request goes, so those places are asked about too | Looking at the saved request only | A careful environment would otherwise be as safe as its least careful CSV row |

## The window

| Chosen | Instead of | Why |
| --- | --- | --- |
| Address on top, request and response below, as in other clients | A new arrangement | An early design dropped the boxes and buttons people know, and nobody could use it. Doe differs in the response, in showing what agents did, and in how far it can be changed |
| One model for the whole window | One for each feature | There is one workspace. Separate models would have to call each other |
| The gallery draws each part to a PNG with the real renderer | A web page of parts | It is what the app will draw |
| A pane that has the keys gets a coloured frame | The toolkit's ring | The ring was heavy on the editor and missing on the response |
| Messages float above the page | A row that pushes it down | Nothing may move under the pointer |
| Every pair of colours in every theme is tested for contrast | Checking by eye | All of the first ten themes failed somewhere |
| Beautify is a button that can be seen | A shortcut only | A feature nobody sees does not exist |
| A tab says what it is with a sign or a word: a pencil for changes that are not saved, "new" for what an agent made | A coloured dot | Nobody could tell what the dot meant |
| An edited folder or environment stays in its tab until Save or Discard, also over a restart | Saving while you type | The same as a request. A secret that was typed and not saved is not kept, because that would put it on disk |
| A secret changes only on Save, together with the rest of the environment | At once, as its box loses the keys | One button saves one page, and Discard takes everything back |
| `dd()` and `dump()` of Laravel are drawn as a tree that folds | Showing their HTML | The page is 90% script and style, and the value is what was asked for |
| An offer to ask for JSON when a page of HTML comes back | Always sending `Accept: application/json` | Some servers answer differently, and then the request on screen is not what was sent |
| A new window wears Silver Doe, a white doe in a dark wood | A plain dark theme | It is the animal of the name, and people remember a window by how it looks. Every plain theme is one click away |
| The picture behind a window is 1440 × 900 | 2560 × 1600 | The larger one took 47 MB more memory, and behind text nobody sees the difference |
| A WebSocket and a gRPC call are requests in the same list, with a method named `WS` or `GRPC` | A place of their own | They belong to the same service, and an agent finds them with the same commands |
| A schema opens beside the query and writes into it | A page of its own | The query is what is wanted, so it stays on the screen |
| The newest message stays in view until somebody scrolls up, then a button counts the new ones | Always following | A line that is being read may not move |
| Any font of the computer, for text and for code apart | A list of fonts in the app | People have chosen theirs already |

## Systems

A Mac has what Doe needs. Linux and Windows get a replacement for each part.

| Part | Mac | Linux | Windows |
| --- | --- | --- | --- |
| Sending | The system's libcurl | The distribution's libcurl | libcurl, linked in, with the TLS of Windows |
| JavaScript | JavaScriptCore | QuickJS-ng, in this repo | QuickJS-ng |
| Changed files | FSEvents | inotify | ReadDirectoryChangesW. The window looks at its pipes by the clock, since pkg/ui cannot wait for one there |
| Secrets | Keychain | Secret Service, through `secret-tool` | Credential Manager, called in the process, so no value is on a command line |
| Walls around a plugin | sandbox-exec | bubblewrap | None yet, so plugins do not run |
| Icons | SF Symbols | Shapes from Lucide, which Doe draws | The same shapes |
| Keys | ⌘ | Ctrl, from the same `keys.toml`. `ctrl` in it is Ctrl+Alt, or Alt with an arrow | As on Linux. AltGr types letters and is never Ctrl+Alt |
| Title bar | The system's | The system's, or Doe's own on GNOME, which draws none | None. The three buttons lie in the top of Doe |
| Choosing a file | The system's panel | `zenity` or `kdialog`, beside the window | The system's panel |
| `doe open` | `open -b` | A lock in the state folder says whether a window is open. If not, `doe-app` beside `doe` starts | As on Linux |
| Package | `Doe.app` | One archive with `install.sh`, for one person and without sudo | One zip with `install.ps1`, for one person and without an administrator |
| Window | Metal | Wayland or X11, Vulkan | D3D12 |

With Homebrew Doe is a formula with the app inside, on a Mac too, and `doe open` opens the app it came with. A cask would be marked as downloaded, and macOS stops such an app until Apple has notarized it. Once Doe is notarized it becomes a cask.

Inside Doe a path has `/` on every system. What Windows gives with `\` is turned at the door, in `core/src/paths.blood`, so ids, history and the names of secrets do not depend on how a path was typed.

When a part is missing Doe says which, and how to install it. It never falls back to something less safe without a word, such as secrets in a plain file or a plugin without walls.

## New versions

| Chosen | Instead of | Why |
| --- | --- | --- |
| Doe asks once whether it may look for a new version each day, at the first start after a workspace was opened | On from the start, or off until somebody finds the switch | Doe had never called anyone by itself. The first start is for the first request |
| It reads where `releases/latest` leads, with one `HEAD` and the user agent `Doe` | The API of GitHub, or a server of ours | One number is all it needs. The API counts calls for each address, and a server of ours would know who uses Doe |
| Never in CI, and never in a window that an agent started. `doe` itself looks only when told `doe update` | A line under every command | What a script or an agent reads does not change from one day to the next |
| A press of Update installs, and Doe opens again on another press | Installing without a word | The Mac app is not notarized and the Windows one not signed. The sums lie beside the files, so they catch a broken download, not somebody who took over the release |
| The installer that comes with Doe does the work, for the window and for `doe update` | A second installer in Blood | One way to check a download and put it in place |
| A Mac app is moved aside and comes back when the new one cannot be put there | Deleting the old one first | A failed update leaves a Doe that starts |
| With Homebrew and on Windows Doe shows the line to run | Replacing itself there too | Homebrew keeps its own list of what is installed. Windows does not let a running program be replaced |
| A failed look by itself is said in About only, and tried again after an hour | A message in the window | Being offline is not news |
| `DOE_RELEASES` names another place for releases | GitHub only | A company with a mirror, and the tests |

## Checks before a push

| Chosen | Instead of | Why |
| --- | --- | --- |
| A `pre-push` hook runs every check, side by side | Only the quick ones | Together they take about a minute, and the command line against a real server finds what the others miss |
| On a push | On a commit | A commit may be half a thought. What others get may not |
| It refuses when the files in the folder are not those of the commit | Checking a copy of the commit | A check of other files says nothing about what is pushed, and a copy is built from the start each time |
| `docs/` may differ, and a commit the remote already has is not checked again | Checking each push | No check reads `docs/`, and a tag or `main` mostly follows a branch that was just checked |
| Each clone turns it on with `git config core.hooksPath tools/hooks` | Turning it on by a build | Git runs no hook of a repo by itself, and a build that changes the settings of Git is a surprise |

## Money

| Chosen | Instead of | Why |
| --- | --- | --- |
| Donations go through GitHub Sponsors, in `.github/FUNDING.yml` | Ko-fi, Patreon or a bank account in the README | The button stands on the page of the repository, and nobody needs another account |
| Nothing in the app asks for money | A reminder in the window | Doe interrupts only for what the person is doing |
