# Roadmap

What comes next, most wanted first. Nothing here is promised to a date. [limits.md](limits.md) says what Doe does not do today.

## 1. Sign in with a browser, in the window

`doe login ID` signs in through a browser today. In the window Send still fails with "Sign in first: doe login ID". What is missing there:

- Send starts the sign-in, with "Waiting for you in the browser" and Cancel.
- The Auth tab has Sign in and Sign out.

Not decided: an API that accepts only `https` callbacks would need a page of ours on the web. Without one it stays out.

## 2. Say when there is a new version

Today nothing says so. The way to a new version is to run the install line again.

- At most once a day, Doe would ask GitHub for the number of the newest release and nothing else. No account, no identifier, no count of users.
- A line in the window and in `doe --version`: "Doe 0.3.0 is out", with what is new and the way to install it. Nothing is installed by itself.
- It can be switched off in Settings, and it is off where `DOE_AGENT` is set or the program runs in CI.

Not decided: whether it is on from the start. Doe has never called anyone on its own so far.

## 3. Cookies, proxy and authority in one place

- A page with the cookies of each host, to read, change and delete.
- One proxy and one certificate authority for everything, not for each request.

## 4. More ways to log in

JWT made from a key, and OAuth 1.

## 5. Coming from another client

- Several files imported at once in the window.
- WebSocket and gRPC requests of Insomnia and Bruno.
- Saved example responses, code snippets, and export to the Postman format.

## 6. Smaller and faster

- Less memory while nothing happens.
- A large response laid out on more than one core.

## 7. Windows

- Plugins, once there are walls to put around them.
- A build for ARM, and signed programs.
