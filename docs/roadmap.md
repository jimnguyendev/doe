# Roadmap

What comes next, most wanted first. Nothing here is promised to a date. [limits.md](limits.md) says what Doe does not do today.

## 1. Sign in with a browser (OAuth2)

Many APIs give a token only after a person signs in on a web page. Doe gets tokens for client credentials and for a name with a password today, and renews them, but it cannot open that page.

This needs no account of Doe and no server of ours. The page belongs to the API you test. Doe opens it in your browser and waits on your own computer for the answer:

1. Doe listens on `http://127.0.0.1:4977/callback` and opens the sign-in page of the API.
2. You sign in there. Doe never sees the password.
3. The page sends the browser back to that address with a code that works once.
4. Doe trades the code for a token and keeps it where it keeps the others.

Decided so far:

- `auth_url` and `redirect` join the OAuth2 settings of a request or folder. With an `auth_url` it is always the authorization code flow with PKCE (S256).
- `redirect` may only be an `http` address of this computer. It has to be entered once at the API, as one of the allowed callback addresses.
- A random `state` is checked when the browser comes back, so another page cannot hand Doe a code of its own.
- In the terminal: `doe login ID [-e env]` and `doe logout`. `doe send` and agents do not open a browser. They fail with "Sign in first: doe login ID".
- In the window: Send starts the sign-in, with "Waiting for you in the browser" and Cancel. The Auth tab has Sign in and Sign out.
- The host of `auth_url` counts as a host that secrets may go to, as the one of `token_url` does.
- An import from Postman takes the addresses and the scope, and says that the callback address has to be added at the API.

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
