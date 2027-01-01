# Design

What Doe looks like, and why. Parts are listed in `app/docs/parts.md`; how to change them is in `app/AGENTS.md`.

## What stays ordinary

People arrive with habits from other clients, so these are where they expect them:

- Requests on the left in folders, each with its method in a fixed column.
- One framed address box: method, address, Send. It is the first thing on the sheet.
- Params, Headers, Auth, Body, Checks and Settings as tabs. A count or a word beside each name shows what is set without opening it.
- Name and value tables whose last row is empty and becomes real when typed in.
- ⌘↩ sends, ⌘S saves, ⌘N is a new request, ⌘K goes to one, ⌘F finds in the response.

## What is ours

- **The sky.** The response starts with a band of colour: clear when the run held, red when it failed. The line across it is how long each past run took, and a point on it opens that run. It is the only picture in the window.
- **Agents are visible.** A dot marks what an agent made since you last looked. A card at the foot of the list says what it did last and goes there. Each run says who sent it.
- **It is yours.** A theme is one TOML file with twelve colours, two skies, corners, grid and fonts. Changing one shows at once.

## Rules

- The window is one hue in three steps: chrome, sheet, raised. Colour means something: Send, live, good, bad. Methods stay grey, except DELETE.
- Text comes in three strengths: ink, quiet, faint. All reach 4.5:1 on their ground. `core/src/theme_tests.blood` checks the bundled themes, and the panel warns about yours.
- Text is 13 pt, data 12 pt mono. Titles are the same family, heavier.
- Everything in one row shares a height: 28 for controls, 36 for the address, 44 for bars, 52 for the title row.
- A chosen thing is one step darker than its ground. No coloured side bars, no underlines.
- Nothing moves on a key press. A hover changes the ground only.
- Labels are verbs or nouns a developer says aloud: Send, Save, Copy as curl. Errors say what happened and what to do.
- What destroys offers Undo. What changes data in a careful environment asks once. A missing variable is never sent.
