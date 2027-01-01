# Why Doe

My coding agent calls APIs more often than I do now. It writes a curl command, reads the answer, writes another one. Ten minutes later the work is done and the ten calls are gone, somewhere up in the terminal. If I want to check one of them, I start again in Postman, which knows nothing about any of it.

So there are two worlds: the one where the agent works, and the one where I look. Doe is an API client that has only one.

## One folder, two doors

A Doe workspace is a folder of small TOML files. One file is one request.

```toml
method = "POST"
url = "{{base}}/orders"
expect = ["status == 201", "json.id exists"]

[body]
type = "json"
text = '{"sku": "A-1"}'

[capture]
order_id = "json.id"
```

You open the folder in a native window. Your agent uses the `doe` command or the MCP server. Both read and write the same files, so a request the agent makes shows up in your list while you watch. You see who sent what, when, and what came back. Git does the sharing, because it already does.

The agent does not get everything you have. It never reads a secret: those sit in the Keychain and come out as dots. It cannot switch off the question Doe asks before a write to production. And a request that wants to upload a file from outside the folder waits until you say yes, whoever wrote it.

## The name

Every API example in the world is about John Doe.

That was the first reason. The second is the animal. A doe lives by her ears, and she can turn each one on its own. In the logo one ear points forward, where the request went. The other is turned back, listening for the answer.

The third reason is for people who have seen a certain silver doe walk through a dark forest in the snow. She shows up without a word, goes ahead, and lights the way to the thing you were looking for. I have liked that scene for a long time.

It is also three letters, which matters when you type it forty times a day.

## What I want it to be

**Fast enough to forget about.** A 100 MB JSON response opens in about a tenth of a second and takes 100 MB of memory. There is no browser inside. The window is drawn by the GPU, straight from Blood.

**Yours to look at all day.** A theme is one file: colours, fonts, a picture behind the window, another along the top. Share it by pushing it to GitHub; someone else takes it with `doe add you/your-theme`. Plugins travel the same way, and they run behind walls: no network, no files, unless you read what they ask for and agree.

**Honest with both of its users.** An error says what happened and what to do next, in a sentence a person can read and an agent can act on. A test that is misspelt fails instead of passing. What Doe cannot do is written down.

**No account.** Nothing to sign in to, nothing sent home. Delete the app and your requests are still there, in files you can read.

## What it is not

Doe is for one person and their agents, and for teams that are happy with Git. It has no cloud, no roles, no dashboards. If you need those, Postman does them well.

It is also young. Read the [list of what is missing](../limits.md) before you move a big collection, and open an issue for what stops you.
