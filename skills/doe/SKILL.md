---
name: doe
description: Call HTTP APIs with Doe and keep the calls as files in the repo. Use whenever you would reach for curl to test an endpoint, and when asked to check, run, add or change API requests in a folder that has doe.toml.
---

# Doe

A workspace is a folder with `doe.toml`. Each request is a TOML file, and its path is its id (`users/create`).
The user sees your runs in Doe.app, so send through Doe rather than curl.

## Work

```sh
doe ls                         # what is there
doe init                       # only if there is no workspace
doe env set base http://localhost:8080
doe new users/create '{{base}}/users' -d '{"name":"Ada"}' \
  --expect 'status == 201' --expect 'json.id exists' --capture user_id=json.id
doe new users/get '{{base}}/users/{{user_id}}' --expect 'status == 200'
doe run users                  # in order; captures flow on; one line each
doe send users/get             # status, failed checks, body cut at 8 KB
doe open users/create          # show the user; -e prod for that environment, --run KEY for one answer
```

Writing the file yourself works too, then check it with `doe send`:

```toml
method = "POST"
url = "{{base}}/users"
expect = ["status == 201", "json.id exists"]

[headers]
X-Trace = "abc"

[auth]
type = "bearer"
token = "{{token}}"

[body]
type = "json"
text = '''
{"name": "Ada"}
'''

[capture]
user_id = "json.id"
```

A folder shows and runs its requests by name, unless its `folder.toml` starts with a list. Names are those of the files and folders in it; what the list leaves out follows by name.

```toml
order = ["login", "create", "get"]
```

`doe mv users/get --before users/create` (or `--after`) writes that list, also across folders.

An id inside the address can be a part with a name: `url = "{{base}}/users/:id"` and a table `[path]` with `id = "{{user_id}}"`. It is encoded for you. `doe set users/get --path id=7` writes it, `doe send users/get --path id=7` is for once.

Checks: `status`, `time`, `size`, `body`, `header.NAME`, `json.path` with `==` `!=` `<` `<=` `>` `>=` `contains` `matches` `exists` `missing` `is`.

## Test with scripts

A request or a folder may run JavaScript before it is sent and after the response, with Postman's `pm` API.
Use `expect` for simple checks and a script when you need logic.

```sh
doe set users/create --after @create.test.js     # also --before; text, @file or - ; "" removes it
```

```js
const user = pm.response.json()
pm.test('the user was made', () => {
  pm.response.to.have.status(201)
  pm.expect(user).to.have.property('id').that.is.a('number')
})
pm.environment.set('user_id', user.id)   // for later requests
console.log('made user', user.id)
```

- In TOML it is `[script]` with `before = '''…'''` and `after = '''…'''`. The workspace's and folder's scripts run first.
- `pm.variables.set` lasts for one request. Use `pm.environment.set` to pass a value on.
- A script may run for 5 seconds. If the `before` script throws, nothing is sent.
- `send` and `run` show failed tests and console lines. `--json` has `tests` and `logs`.
- Not available: `pm.sendRequest`, `pm.visualizer`, `pm.cookies.jar`, `pm.vault.set`, `setInterval`, and `require` of anything but `crypto-js` and `tv4`.

## Run a folder with data

```sh
doe run users --data users.csv --report result.xml    # once for each row
```

- `--data` takes `.csv` (with a header row) or `.json` (an array of flat objects). A row overrides variables and is `pm.iterationData`.
- `-n 5` sets the number of iterations, `--bail` stops at the first failure, `--delay 200` waits 200 ms between requests.
- `--report` writes `.xml` (JUnit) or `.html`. Give it twice for both.
- `pm.execution.setNextRequest('name or id')` jumps inside the folder, `null` ends the iteration, `pm.execution.skipRequest()` skips. One iteration stops at 1000 requests.

## WebSocket, gRPC and GraphQL

```sh
doe new live/follow 'ws://localhost:4000/orders' --message '{"type":"follow","order":"{{order}}"}' --stop-after 3
doe send live/follow --for 10s                 # without --for it leaves after 5 s of silence, and after 60 s in any case; also --count N, --quiet
doe send live/follow --say '{"type":"note"}'   # says this instead of what the file holds
doe schema shop/orders --find order            # what a GraphQL or gRPC server can do; --type NAME for one type
doe schema shop/orders --example orders        # a query, or a message, ready to send
doe schema openapi.yaml --find "order cancel"  # REST: operations of an OpenAPI or Swagger file
doe schema openapi.yaml --example "POST /orders"   # fields, login, responses, and the request as TOML
doe new courier/get grpc://localhost:50051 --call shop.v1.Orders/Get --message '{"id":"7"}'
```

- Look with `doe schema` before you write a query, a message or a REST request. It is shorter than the documentation.
- To call one endpoint of an OpenAPI file, do not import all of it: `--example` gives the TOML for `doe set ID --file -` or the `write` tool. `--full` shows every optional field.
- The response of a conversation is `{"received": […], "sent": […], "closed": …}`, so a check is `json.received[0].status == "packed"`.
- gRPC is read from the server, or from a file in the workspace with `--proto FILE`. `grpcs://` is with TLS. Its outcome is the HTTP status that goes with the gRPC code: `status == 200` for OK, `status == 404` for NOT_FOUND.
- A GraphQL subscription goes over `ws://`.

## Load test

```sh
doe load orders --users 50 --for 1m --p95 300ms --errors 1     # exit code 1 when it does not pass
doe load orders --shape limit --p95 300ms                      # how many users it holds
```

- You can only load a server on this machine. Against another one, and for writes in a careful environment, give the user the command to run.
- `--shape` is `steady`, `climb`, `spike` or `limit`. `--pause 1s` is the time a user waits between rounds.
- A request that keeps a token goes out once for each user. `--once ID` and `--every ID` change that.
- When a folder needs a token from elsewhere, name the login first: `doe load sign-in/token orders`.
- `--data users.csv` gives each user a row, `--report F.html` writes a page, `doe load orders --last` shows the newest result. The user sees it in Doe.app too.

Made new each time, in requests and in `pm.variables.replaceIn`: `{{$uuid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`, `{{$randomEmail}}`, `{{$randomFullName}}`, `{{$randomPhoneNumber}}`, `{{$randomPassword}}`, `{{$randomUrl}}`, `{{$randomWord}}`, `{{$randomPrice}}` and most other names of Postman.

## Sign in with a browser

For an API that wants a person to sign in on a web page, the `[auth]` of the request or folder is:

```toml
[auth]
type = "oauth2"
auth_url = "https://id.example.com/authorize"    # with this it is always a code with PKCE
token_url = "https://id.example.com/token"
client_id = "{{client_id}}"
scope = "openid orders"
```

- You cannot sign in. When a send fails with `Sign in first: doe login ID` or `Sign in again: …`, give the user that command, or ask them to press Send in the window, which signs in too. Wait, then send again.
- The user has to add `http://127.0.0.1:4977/callback` once at the API, as an allowed callback address. For another one set `redirect`: only `http` on `127.0.0.1`, `[::1]` or `localhost`.
- Parameters the API wants besides, such as `audience` or `prompt`, go into the query of `auth_url`.
- A sign-in goes only to the hosts and ports of the request it was made for. Another one fails with the `doe allow sign-in …` command for the user.

## Import

`doe import FILE --into FOLDER` reads Postman, Insomnia, OpenAPI, HAR (from the browser's network panel), `.http` and a Bruno folder. A curl command goes in quotes: `doe import 'curl …'`.
A credential found in the file is not written: the request gets `{{token}}` or the like, and stderr has the `doe secret set` command for the user. `not imported:` lines name everything else that was left out.

## Captured values

A value from `capture` or `pm.environment.set` is used before the one in the environment's file. `doe env show` lists them, with the request each came from. When a send uses an old value: `doe env forget NAME`, or `--all`.

## Read little

- `--pick json.items[0].id` prints one value.
- `doe send ID --sent` also shows what went out: the address, the headers and the body, secrets hidden. Look there first when a server answers in an unexpected way. `doe last ID --sent` shows it for an old run.
- A page made by Laravel's `dd()` or `dump()` is printed as its values. When an error comes back as a web page, ask for JSON: `doe set ID -H 'Accept: application/json'`.
- `doe last ID` shows the last response again without sending; `--full` or `-o FILE` for all of it.
- `doe diff ID` shows what changed between the last two runs.
- After `doe send`, the last line says how to show that answer to the user. `doe run` names the run of each request.
- `doe history [ID]` lists runs. `--json` on any command gives one object.

## Looks and plugins

A look is a layout and a theme; a plugin is a small program that reads or changes what goes through Doe.
Both live in `DOE_HOME` (else `~/.config/doe`); read `AGENTS.md` there before writing one.

```sh
doe add owner/repo              # or ./a-folder; lists what it brings, then asks
doe share ./my-look             # the look in use as a new folder, ready to push
doe theme new Sky --picture sky.jpg   # --top puts the picture along the header
doe plugin                      # name, hooks, permissions, approved or changed, on or off
doe plugin log ID               # also: off ID, on ID
```

- `add` needs the user's yes: show them the list, and add `--yes` only after they agree. A plugin is a program, so only the user can approve one or add a pack that has one. Give them the command.
- Any change to a plugin's files asks again.
- A plugin with `before_send` that is on sees every `send` and `run`. If it says stop, fails or is not approved, nothing is sent and the message names it.

## Rules

- Exit codes: 0 ok, 1 a check failed, 2 usage or setup, 3 nothing came back.
- `doe update --check` says whether there is a newer Doe. `doe update` replaces the program the user works in, so give them that command instead of running it.
- Never write a credential into a file. Name it `{{token}}` and ask the user to run `doe secret set token -e dev`. Output hides its value. A secret goes only to hosts where the user has sent it, so a first send may be refused: show the user the address and ask them to press Send in Doe once. Do not look for a way around it.
- A careful environment (usually prod) takes no write from you, also with `--yes`. Nor can you make it ask for an OAuth2 token at a `token_url` where the user never got one: the message has the `doe allow token …` command for them. Say what the request changes and show it: `doe open users/create -e prod`. The user presses Send. Do not look for a way around it.
- A missing `{{name}}` means nothing was sent. The message says how to set it.
- `doe help` lists every command and flag.

## MCP

`doe mcp` serves the same over stdio: `list`, `read`, `write`, `delete`, `move`, `send`, `run`, `history`, `env`, `import`, `open`.
Scripts go in the TOML given to `write`. `run` takes `data`, `iterations`, `bail`, `delay` and `report`.
