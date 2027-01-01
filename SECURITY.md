# Security policy

Doe is young. It has not had an independent security audit, and the Mac app is signed but not notarized by Apple. It holds the keys to your APIs, so a mistake here matters: please report one even when you are not sure.

## Reporting a vulnerability

[Report it privately](https://github.com/jimnguyendev/doe/security/advisories/new) through GitHub. Keep the details out of public issues, pull requests and discussions.

These are always worth a report:

- A secret shows up in a file, the history, the output of `doe`, MCP, or what a plugin sees.
- A secret, or a file from outside the workspace, goes to a host the person did not agree to.
- A workspace, an import, a theme or a pack written by somebody else runs a program, or writes outside its folder.
- A plugin gets past its walls, or runs without its approval.
- A server makes Doe crash, run something, or steer the terminal with what it answers.
- A write reaches an environment marked careful without a yes.
- An agent does any of these through the command line or MCP.

Include what you have of this:

- The version (`doe version`) or commit, the system and its architecture.
- Where it happened: the window, the command line, MCP or a plugin.
- A small workspace or server that shows it, with made-up data. What you expected, and what happened.

Take keys, tokens, cookies and personal data out of logs, request files and pictures. `doe export` and `doe last --sent` hide the secrets Doe knows about, not the ones typed into a body. Test only servers you own or may test.

Please keep it private until a fix is released. You are named in the release notes unless you would rather not be.

## Versions

Fixes go into the next release. Older versions get none. If you can, try the [latest release](https://github.com/jimnguyendev/doe/releases/latest) first and say whether it is still there.

## What to expect of Doe

[docs/security.md](docs/security.md) lists who is trusted with what, every rule, and the test that holds it. [docs/limits.md](docs/limits.md#security) lists the gaps that are known. One of those is not a new vulnerability, but a way to close it is welcome.
