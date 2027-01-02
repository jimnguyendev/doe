# Security

What Doe protects, from whom, and the test that holds each rule. A change that breaks a rule here needs a decision in `docs/decisions.md`, not only a new test.

## Who is trusted

| | Trusted with |
| --- | --- |
| The person at the keyboard | Everything |
| An agent using `doe` or MCP | Requests, files of the workspace and answers. Not the value of a secret |
| The files of a workspace | To say what to send. Somebody else may have written them, so a file alone never makes Doe read a secret, a shell variable or a file outside the workspace for a new place |
| A plugin | What its approval says, inside walls |
| A server | Nothing. Its answer is data |

An agent that has a shell can run `curl`, or the system's own tool for secrets. Doe does not stop that, and cannot. It keeps secrets out of what an agent reads and writes while it works through Doe.

## Secrets

| Rule | Held by |
| --- | --- |
| Files, history, `--json`, MCP and errors hold names or `••••`, never a value | `cli/e2e.mjs`: "no secret on disk", "no secret over MCP", "no part of a secret in the history" |
| A response that repeats a secret is masked before it is cut, so no half of one is left | `cli/e2e.mjs`: "no part of a secret on screen" |
| A secret goes to a host only after the person sent it there or said yes | `allow_tests`: "a secret goes only where the person sent it or said it may go" |
| That host is the one the address leads to: a second address in its path or query does not count, and nothing is sent when Doe and libcurl read the host differently | `allow_tests`: "a secret is asked about for the host the address really leads to"; `sign_in_tests` of `wire`: "the host a person allowed is the one libcurl goes to, or nothing goes" |
| A script cannot put a secret away under another name | `allow_tests`: "a script does not put a secret away under another name" |
| A value of the shell and a file outside the workspace each need a yes. Choosing the file in the dialog of the system is one | `allow_tests`, first two |
| Credentials stay with their host when a redirect leaves it | `wire_tests`: "a redirect keeps what belongs to the host and nothing elsewhere" |
| A locked or cancelled Keychain is an error, not a missing secret | `secrets_tests` |
| On Windows, Digest and NTLM without a user are refused. The system would log in as the person who is signed in | `wire_tests`: "what cannot be a request is refused before anything is sent" |
| A credential found in an import is not written to disk | `cli/e2e.mjs`: "no credential of an import is on disk" |

## Signing in with a browser

| Rule | Held by |
| --- | --- |
| Only the person signs in or out. Nothing else opens a browser, and an agent is told to ask | `cli/e2e.mjs`: "Only the user can sign in", "Sign in first" |
| The browser can come back only to this computer: `127.0.0.1`, `[::1]` or `localhost`, and no other address is listened on | `sign_in_tests`: "a callback is on this computer and written plainly"; `cli/e2e.mjs`: "another address of this computer is not listened on" |
| A callback without the right `state`, on another path, with another method, too long or half done is refused, and the wait goes on | `cli/e2e.mjs`: "a wrong state is answered 400" and those after it |
| A callback counts once. The port closes before the code is traded, and after a cancel, a refusal and the time limit | `cli/e2e.mjs`: "a second callback finds nobody"; `sign_in_tests` of `wire`: "a cancel and the time limit both free the port" |
| The code is of no use without the verifier, which never leaves Doe but for the token server | `cli/e2e.mjs` against `/grant`, which checks it |
| The page in the browser repeats nothing, has no script and is not kept | `cli/e2e.mjs`: "the page says it can be closed and holds nothing else" |
| Only an `http` or `https` address is opened, as one argument and never through a shell, and no secret is in it | `sign_in_tests`: "the page to sign in at keeps its own questions, and Doe's are Doe's"; `cli/e2e.mjs`: "the browser gets the address, and only that" |
| What came of signing in goes to the hosts of the request the person signed in for. Another host, also another `token_url`, another port, plain `http`, `verify = false` or a `ca` file of its own, needs a yes | `sign_in_tests`: "a sign-in goes only to the hosts of the request a person signed in for", "a token's place tells another port and a way without protection apart" |
| When the token would go further than the server of the page, the person is told and asked before a browser opens. A sign-in that did not finish allows nothing | `cli/e2e.mjs`: "a sign-in that did not happen allows nothing"; the window's "Send signs in with a browser first, and then sends" |
| An answer that names another server than the page is refused | `sign_in_tests`: "an answer from another server than the page is known by its issuer" |
| The token of an app and the sign-in of a person are never taken for each other | `sign_in_tests` of `wire`: "the token of an app and the sign-in of a person never share a file" |
| A token that a server repeats is gone from the body before a capture or a script sees it | `sign_in_tests` of `wire`: "a token that comes back in a body is gone before anybody can keep it" |
| A sign-in in one environment is not used in another | `sign_in_tests`, the same |
| No code, verifier, token or client secret on screen, in `--json`, in the history or on disk, but for the file of tokens, which only the person can open | `cli/e2e.mjs`: "a token that is echoed stays hidden", "nothing of a sign-in in", "only the person can read the token" |

## Writing where it hurts

| Rule | Held by |
| --- | --- |
| A `careful` environment sends no write without `--yes`, or a confirmation in the window | `cli/e2e.mjs`: "a careful environment sends no write without --yes" |
| The `--yes` of an agent does not count there, and the MCP server has no such field. Only the person sends that write | `cli/e2e.mjs`: "an agent cannot say yes to a write in a careful environment", "an agent over MCP writes nothing to a careful environment" |
| An agent cannot make Doe ask for a token there, which is a POST too, at an address where the person never got one | `allow_tests`; `cli/e2e.mjs`: "doe allow token" |
| An environment is not replaced by one whose name this disk takes for the same, such as `PROD` for `prod`. An agent saves no response over a file that Doe reads | `files_tests`: "a name that this disk takes for another one is not written over it", `cli/e2e.mjs`: "another spelling of its name does not replace a careful environment" |
| An agent starts no load test against another computer, or with writes in a careful environment | `cli/e2e.mjs`: "an agent cannot say yes to a load test" |
| A script cannot turn a read into a write there | `cli/e2e.mjs`: "a script cannot turn a read into a write in prod" |
| A load test sends no write to a careful environment, and nothing to a host that was not agreed to, also when a script or a CSV row asks for it | `cli/e2e.mjs`, the load checks |
| A request file that cannot be read is never written over | `files_tests` |
| An agent writes no report outside the workspace, or over a file that is not a report | `cli/e2e.mjs`: "an agent writes no report outside" |
| A link inside a workspace is not entered, written through or removed through | `files_tests` |
| A missing variable stops the request before a connection is made | `cli/e2e.mjs` |

## Plugins

A plugin is a program somebody else wrote. It runs only after its approval text was accepted, and any change to its folder asks again.

It runs inside `sandbox-exec` on a Mac and `bubblewrap` on Linux. It may read the system's programs and its own folder, and write one data folder. Without `network = true` it has no network. If the walls cannot be built, it does not run. Windows has none yet, so there no plugin runs.

| Rule | Held by |
| --- | --- |
| Reading the home folder, the workspace or Doe's own state, writing outside its data, reaching a port, a socket or another program: all refused | `plugin_walls_tests`, which first shows that each attack works without the walls |
| The same for a program the plugin starts | `plugin_walls_tests`: "the walls hold for a child too" |
| No walls, no plugin | `plugin_walls_tests`: "the walls are refused to none" |
| It sees `••••` unless its approval says it gets secrets | `plugin_talk_tests`: "a plugin without secrets never gets one" |
| It cannot send the request, and the credentials in it, somewhere else | `plugin_talk_tests` |
| A request is not sent when the plugin that had to see it fails | `plugin_run_tests` |
| Any change asks for approval again, and approval is of what the file says now | `plugin_tests` |

## Packs

A pack shows every file it will write, and what each plugin may do, before anything is installed. One that reaches outside its folder is refused whole. An agent needs `--yes` to add one, and cannot add one that has a plugin or approve a plugin: that is for the person.

Held by `pack_tests` and `cli/e2e.mjs`: "a refusal writes nothing".

## What `careful` does not stop

Doe keeps an agent from using Doe for such a write. It does not keep the agent from the server.

- An agent with a shell can use curl, or start `doe` in a way that hides that it is an agent. Doe knows one by `DOE_AGENT` and by the variables that Claude Code, Codex, Cursor and others set.
- An agent can send to the same address from an environment that is not careful.
- An agent with a shell can edit `env/prod.toml` itself and take `careful` out. It shows in the diff of the workspace.
- A write is told by its method, by a header such as `X-HTTP-Method-Override`, or by a mutation of GraphQL. A server that changes something on a plain GET is not noticed.
- Keeping the credential of prod as a secret of the careful environment means no agent reads it from a file. It does not keep an agent that passes for you from sending a request with it. Where that matters, give Doe a credential that may only read.
- A command you type into the shell of an agent, such as `!doe send` in Claude Code, counts as the agent's.

## What Doe calls by itself

Nothing, until the person says yes to looking for a new version once a day. Then it sends one `HEAD` to the releases on GitHub, without a cookie, an identifier or the version in use. GitHub sees the address of the computer, as with any page.

| Rule | Held by |
| --- | --- |
| No look before a yes, after a no, in CI or for an agent | `updates_tests`: "nobody is called by itself before a yes, after a no, or for an agent" |
| A look asks for the number and nothing else | `cli/e2e.mjs`: "only the number was asked for" |
| A download whose sum is wrong replaces nothing | `cli/e2e.mjs`: "a wrong sum replaces nothing" |
| What is copied for a report names no folder and no workspace | `updates_tests`: "what is copied for a report names the version and the system, and no folder" |

The sums come from the same release as the files. They say that the download is whole, not who made it.

## The agent's own settings

Doe never writes to the settings of Claude Code, Codex or another agent. It shows the line that adds the MCP server, and you run it.

## Known gaps

They are listed in `docs/limits.md`, under Security.

## Reporting a problem

See [SECURITY.md](../SECURITY.md): privately, not in a public issue.
