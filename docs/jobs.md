# Jobs to be done

Sources: the code of Kurlo 3.4.1 and Hoppscotch 2026.12.0, and the open issues of Hoppscotch and Bruno. Nobody has been interviewed yet. What is only a guess says so.

## Who

First, a backend developer who looks after several services, each with dev, staging and prod. Most calls to those APIs are made by an agent in a terminal, and this person checks them by eye.

Second, the agent itself, running in the folder of the repo. It cannot see the screen, and every byte of output costs it something.

Doe is not made for teams that need a shared cloud and permissions.

## The job

Check that an API answers the way I think it does, and keep that check for next time.

How it should feel: sure that the agent really made the call, and made it to the right place.

When it comes up: an endpoint was just changed, another team sent its documentation, or prod reports an error and that exact request has to be sent again.

What people use today: Postman, curl in the shell history, `.http` files, or a curl an agent wrote and threw away.

The moment that hurts: the agent made ten requests in the terminal. Seeing them means scrolling through a log, and the collection in Postman knows nothing about them.

## Steps

| Step | What a better tool does | Evidence |
| --- | --- | --- |
| Find | Less time to find a request that ran before | Hoppscotch #870 (108 reactions): keep collections in Git |
| Prepare | Fewer tokens that end up in a file or a log | Hoppscotch #4354 (13), Bruno #949 (8), #1841 (6) |
| Confirm | Fewer requests sent to the wrong environment or with a variable missing | Kurlo sends `{{name}}` as it stands when it has no value |
| Send | Less time from wanting a call to having its answer | A guess |
| Read | A large response that does not freeze the machine | Bruno #10073: 4.9 MB of HTML hangs the window. #5944 (9) |
| Compare | Know what changed since last time | A guess |
| Keep | A person and an agent see the same thing at once | Bruno #5498 (12) |
| Hand over | An agent reads the result without spending many tokens | Bruno #3111 (11): print the response to stdout |

## What moves people, and what holds them

- Push: the collection and the agent's work live in two separate worlds.
- Pull: the agent is done, the window opens, and everything is there.
- Worry: losing a Postman collection, leaking a token, writing to prod by mistake.
- Habit: ⌘↩, `{{name}}`, pasting a curl.

Doe answers worry with an import that reports what it could not bring, a secret store, and `careful` environments. It answers habit by keeping the keys and the syntax.

## What Doe has to do

| # | Job | Where |
| --- | --- | --- |
| 1 | An agent creates, changes, deletes and renames requests | CLI, MCP, TOML files |
| 2 | A person creates, changes, deletes, renames, copies and moves them | Window |
| 3 | Open the right request, or the right run, from a terminal | `doe open` |
| 4 | See what an agent ran | The strip of runs, with who ran each |
| 5 | The window follows a file that changed on disk, and keeps unsaved edits | Window |
| 6 | Turn a pasted curl into a request | Address, `doe import` |
| 7 | Query, headers, and a body: JSON, text, form, multipart, file, GraphQL | Window, files |
| 8 | Auth: bearer, basic, digest, API key, OAuth2 client credentials or a sign-in with a browser, AWS SigV4, or the folder's | Window, files |
| 9 | Variables of the workspace, a folder or an environment, and made-up values | Window, files |
| 10 | Keep secrets out of files, logs and history | Keychain, Secret Service, Credential Manager |
| 11 | Send nothing while a variable has no value | Everywhere |
| 12 | Ask before writing to a dangerous environment | `careful` |
| 13 | Check a response, and take a value from it for the next request | `expect`, `capture`, JavaScript |
| 14 | Run a folder, with an exit code | `doe run`, window |
| 15 | Read a response: laid out, raw, headers, the time of each step | Window |
| 16 | Search and filter a response | Window, `--pick` |
| 17 | Scroll a response of 50 MB without a stutter | Window |
| 18 | Compare two runs | Window, `doe diff` |
| 19 | Make a theme and see it at once | Window, TOML files |
| 20 | Move from Postman, OpenAPI, Insomnia, Bruno, HAR and `.http` | `doe import`, window |
| 21 | Copy a request as curl | Window, `doe export` |
| 22 | Watch a stream (SSE) arrive | Window, CLI |
| 23 | Put many users on a server at once, and say whether it holds | Window, `doe load` |
| 24 | Read a `dd()` of Laravel without a browser | Window, CLI |
| 25 | Talk to a WebSocket: say something, read what comes, keep the conversation | Window, `doe send` |
| 26 | Call a gRPC method, also a streaming one, without writing its message from memory | Window, `doe send`, `doe schema` |
| 27 | Find out what a GraphQL or gRPC server or an OpenAPI file offers, and have the request written | Window for a server, `doe schema` |
| 28 | Know that there is a new version, and get it | About Doe, `doe update` |

Left out on purpose: accounts, cloud sync, mock servers, Kafka, MQTT and SOAP. Each is a product of its own.
