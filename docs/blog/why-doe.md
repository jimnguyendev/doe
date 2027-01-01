# Doe: an API client for you and your coding agent

My coding agent calls APIs more often than I do now. It writes a curl command, reads the answer, writes another one. Ten minutes later the work is done and the ten calls are gone, somewhere up in the terminal. If I want to check one of them, I start again in Postman, which knows nothing about any of it.

Every API call my agent makes through Doe is already in my desktop client, with the response, ready to inspect and replay.

![The window of Doe, with a request an agent made](../pictures/window.jpg)

## How it works

A workspace is a folder of small TOML files. One file is one request.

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

I open the folder in a native window. The agent uses the `doe` command or the MCP server. Both read and write the same files, so a request the agent makes shows up in my list while I watch. I see who sent what, when, and what came back.

The files live in the repo, next to the code they call. A change to an endpoint and the change to its request are reviewed in the same pull request.

## What the agent cannot see

Secrets sit in the Keychain, and the agent gets dots. A token goes only to a host I have sent it to myself. A write to production asks me first, and the agent cannot switch that question off. A request that wants to upload a file from outside the folder waits until I say yes, whoever wrote it.

This guards against a mistake, and against a request file that somebody else changed. It does not guard against an agent that sets out to get around Doe: with a shell of its own it can still run curl. What is protected, and the test for each rule, is in [security.md](../security.md).

## Fast

There is no browser inside. Doe is written in Blood and draws its window directly on the GPU. The app is 17 MB, and the whole process sits at about 80 MB with a workspace open, or 93 MB with the pictures of the theme it starts with.

A 100 MB JSON response is laid out in 0.14 s, and the formatted view adds 5 MB to what the response itself takes. Searching all of it takes 9 ms. These are from my own Mac. [performance.md](../performance.md) has the commands to repeat them.

## Yours to look at all day

A theme is one file: colours, fonts, a picture behind the window, another along the top. Push it to GitHub and someone else takes it with `doe add you/your-theme`. Plugins travel the same way. They run behind walls, with no network and no files unless you read what they ask for and agree.

## The name

Every API example in the world is about John Doe.

There is also the animal. A doe can turn each ear on its own. In the logo one ear points forward, where the request went, and the other is turned back, listening for the answer. And some of you will remember a silver doe in a dark forest, who says nothing and lights the way.

It is three letters, which matters when you type it forty times a day.

## What it is not

Doe is for one person and their agents, and for teams that are happy with Git. There is no account, no cloud and no roles. Delete the app and your requests are still there, in files you can read.

It is young. Read [what is missing](../limits.md) before you move a big collection, and open an issue for what stops you.
