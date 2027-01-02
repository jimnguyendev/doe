# User journeys

Each journey names where it can break and what must be true in the real app before it counts as done.

## A. The agent works, the person looks (the main one)

It starts in a repo, when someone asks an agent to check the `users` endpoints.

1. The agent runs `doe ls`, sees nothing, and makes three requests with `doe new` or by writing files.
2. It runs `doe run users -e dev`. Each request is one line, and a failure says why.
3. The person types `doe open users/create`.
4. The window shows that request, the response that just came, and who ran it.

Can break: the app is not open, it shows another workspace, the request was just deleted, a file has a mistake in it.

Done when: after step 3 the agent's response is on the screen, with nothing else to press.

## B. The person edits, the agent goes on

1. The person changes a header, adds a check, and presses ⌘S.
2. The agent runs `doe show users/create` and sees the new version.
3. The agent renames one request and deletes another. The list in the window follows.

Can break: both edit the same request.

Done when: the list follows within a second. Unsaved edits are never written over. The app says the file changed and lets the person choose which version to keep.

## C. Paste a curl and keep it

1. Copy a curl from the browser, press ⌘N, then ⌘V in the address.
2. Doe splits it into method, URL, headers and body.
3. ⌘↩ sends it. ⌘S saves it.

Can break: an option Doe does not know. It lists what it left out.

Done when: one shortcut after the paste brings a response.

## D. A missing variable, the wrong environment

1. Switch to `prod` and send.
2. `{{token}}` has no value there. Doe does not send. It names the variable and where to set it.
3. In a `careful` environment, a request that writes has to be confirmed. An agent cannot confirm it: it shows the request, and the person presses Send.

Done when: a test server sees no connection while a variable is missing.

## E. A large response

1. 50 MB of JSON. The size grows while it arrives, and it can be stopped.
2. Then it scrolls, and can be searched and filtered by path.

Can break: it is not JSON, one line is megabytes long, it is larger than the limit.

Done when: scrolling has been measured, not only tried.

## F. What changed since last time

1. The strip above the response has one mark for each run.
2. An older mark shows that run. Compare shows the lines that changed.

Done when: a response the agent got can be compared with one the person got.

## G. Make it look like mine

1. Open the themes, pick one, and copy it.
2. Change a colour, the font, its size. The window follows at once, and says which colours are hard to read together.
3. A theme edited as a file, by a person or an agent, shows in the window too.

Can break: the file has a mistake. Doe keeps the theme it has and names the line.

## H. Come from Postman

1. `doe import postman.json`, or the same from the window.
2. Folders, auth, variables and bodies are kept. What could not be brought is listed.

Done when: nothing is lost without a word on real files exported by other products.

## I. Get a new version

1. At the first start after a workspace was opened, Doe asks whether it may look for a new version once a day. Both answers are kept, and About Doe has the switch.
2. When there is one, a card says so: what is new, not now, or Update.
3. Update installs it while the person works on. Open Doe again brings back the tabs and the unsaved edits.

Can break: no network, a download that is not whole, an app the system does not let Doe replace. The Doe in use stays, and the card can be pressed again.

Done when: a person gets the next version without a terminal, and nobody was called who had not said yes.

## Errors

An error says what is wrong, then what to do. None is swallowed. Success is quiet: the result is the message.

| Error | Where | What it says |
| --- | --- | --- |
| The host is not found | In place of the response | Could not find host api.local. Check the address or your VPN. |
| The connection is refused | In place of the response | Nothing is listening on localhost:8080. |
| The certificate is not valid | In place of the response | libcurl's sentence, and how to stop checking for this request only |
| A variable has no value | Before sending | token has no value in prod. |
| A TOML file has a mistake | The list and the request | The line, the column and the reason |
| Saving failed | The request | The system's reason. The edits stay |
