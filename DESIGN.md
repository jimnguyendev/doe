# Design

What Doe looks like, and why. Parts are listed in `app/docs/parts.md`; how to change them is in
`app/AGENTS.md`; the words are in `docs/words.md`.

Doe is read more than it is looked at: someone sends a request and wants to know whether it worked,
then why not. So the response and what failed are the loudest things in the window, and everything
else is quiet.

## What stays ordinary

People arrive with habits from other clients, so these are where they expect them:

- Requests on the left in folders, each with its method in a fixed column.
- One framed address box: method, address, Send.
- Body, Params, Headers, Auth and Settings as tabs. A count or a word beside a name says what is set without opening it.
- Name and value tables whose last row is empty and becomes real when typed in.
- ⌘↩ sends, ⌘S saves, ⌘N is a new request, ⌘K goes to one, ⌘F finds in the response.

## What is ours

- **The picture.** A theme may have one across the top and one behind the panes. Both can be turned off in Settings, and a person can set their own.
- **Agents are visible.** The word new marks what an agent made since you last looked. The foot of the list says who did what last. Each run says who sent it.
- **Everything is set in one typeface**, a monospace, because most of what is shown is code.
- **It is yours.** A theme is one TOML file. Changing it shows at once.

## Rules

Each of these came from somebody using the window and being let down. What code can check is checked
by the file in brackets.

### Colour

- Colour says something: a method, good, bad, changed, where the keys go. Ordinary values are grey. Two strong colours side by side mean one of them is decoration; take it out.
- No coloured dots: nobody can tell what one means. A pencil is a request with changes that are not saved, the word new is what an agent made, a triangle is an environment to be careful with.
- Nothing is said by colour alone. A failed check also has a cross, a method its name, an edited tab a pencil.
- Words reach 4.5:1 on every ground they are laid on, also hovered, chosen and marked. Signs and selected words reach 3:1. New grounds go into the test. [`contrast_tests.blood`]
- Every picture is washed out until the faintest text over it still reads. [`picture_tests.blood`]

### Where the keys go

- One sign for it everywhere: the line around the thing takes the theme's live colour, one point wide. Panes, the address, tabs, buttons, rows and menus alike. Never a second ring. [`ui.mjs`]
- A press anywhere in a pane's text gives it the keys, the response included. Arrows, Page Up, Home and ⌘A then work in it.

### Nothing moves by itself

- Something moves only when the person moved it, and at once. [`window_tests.blood`]
- Questions and problems float over the window. They never push a pane.
- A sign that comes and goes, such as the pencil of an edited tab, keeps its place while it is gone.
- Tabs stay where they are when another opens, whatever button the open one brings.
- A body is called wrong when typing pauses, not at every key.
- A key press never animates.

### Long and strange values

- A name stays in one line and ends in "…". Names that differ at their end, such as environments, are cut in the middle. The whole name is in the menu or the tooltip.
- Status, time, size and counts are never cut. What gives way in a narrow pane, in order: air, notes, words on buttons that have a picture.
- Lines of a response are cut at the edge of the pane, without "…", because that would look like data.
- Try `options`, emoji, Japanese, 300 requests, 12 tabs and a 940 point window before calling it done.

### Pressing

- What can be pressed shows a hand, changes under the pointer, and has a name for VoiceOver. [`ui.mjs`]
- What people need weekly has a button with a word on it. A key, a right click or the palette is a second way, never the only one.
- Everything in the window answers to a right click with what can be done to it.
- A picture stands alone only when everybody knows it: search, copy, close, more.
- Removing one row is a small faint ✕. The red ✗ belongs to what failed.

### Selecting

- All text from a server can be selected and copied. The selection lies on the words, also while scrolled.

### Words

- Two labels on one screen never mean nearly the same. A "test" is JavaScript, a "check" is one line such as `status == 200`.
- Errors say what happened and what to do.
- What destroys offers Undo. What changes data in a careful environment asks once. A missing variable is never sent.

### Sizes

- 13 pt text, 12 pt data. Everything in one row shares a height from `app/src/tokens.blood`.
