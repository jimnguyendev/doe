# The window

Everything drawn in `Doe.app`. Start here before changing a screen.

| You want to | Read | Change |
| --- | --- | --- |
| Change a colour, size, corner or font for everyone | `src/tokens.blood`, `../DESIGN.md` | `src/tokens.blood`, or a theme file |
| Use a button, field, menu, tab, notice | `docs/parts.md` | the feature's `view.blood` |
| Add or change a part | the closest file in `src/components/` | that file and its shelf in `src/gallery/parts.blood` |
| Arrange parts into something used twice | `src/blocks/address.blood` | `src/blocks/` |
| Change what happens on a click | the feature's `controller.blood` | the same |
| Read or write files, send, watch | `src/features/app/model.blood` | the same |

## Layers

Each knows only those above it in this list.

1. `tokens.blood`: colours, sizes, corners, type. The only place with a literal colour or font size.
2. `ui.kit` and `ui` from Blood: focus, keyboard, typing, hit testing. Reuse before writing behaviour.
3. `components/`: one styled part each. They take values and a message, and know nothing of requests.
4. `blocks/`: parts arranged for an API client: the address box, the name and value table, the title bar.
5. `features/<name>/`: a screen. `view` draws from the state and sends messages. `controller` is pure: a message changes the state and may ask for a `Job`. One model, `features/app/model.blood`, does the jobs between two turns; it is the only file that touches the disk, the network and the Mac. Words stay in the view, in English, inside `l.say(...)`; `art/words/` has the other languages and `node tools/words.mjs` says what is missing. Read `../docs/words.md` before writing one.

`gallery/` draws every part in every state and the whole window into pictures, with the real renderer and no window.

## Order of work

1. Make the part alone. Give it a shelf in the gallery with every state below.
2. `blood build doe.gallery.main -o build/gallery && build/gallery <folder>`, then open the pictures at full size, in the lightest and the darkest theme.
3. Only then use it in a screen.
4. `node app/tools/ui.mjs` must pass. `node app/tools/ui.mjs docs` rewrites `docs/parts.md`.

## States

Go through this list for everything that can be pressed, typed in or dragged. `ui.mjs` catches the first three, the window tests the next three, and the rest need eyes.

1. Pointer: a hand on what can be pressed, a text bar on what can be typed in, arrows on an edge that moves. The plain arrow means nothing happens here.
2. Hover and press: each has a colour of its own, `hover_bg` and `pressed_bg`.
3. Name: `describe_label` in the person's language, and for a switch or a tab also whether it is on.
4. Keyboard: an action has a line in `core/src/keys.blood`, its button shows the key, and a list moves with the arrows.
5. Escape closes what floats. Keys declared behind a floating part do not work while it is open, so declare them inside it.
6. Focus: opening something to type in puts the cursor there.
7. Disabled, wrong, empty, loading, one item, thousands of items.
8. A long name, Vietnamese words, Chinese words, and a window of 940 by 560.
9. Every theme, and the two with a picture behind first.

`src/features/app/window_tests.blood` opens the real window without a screen and presses real keys. Add to it when a screen gains something to press.

A screen is done when the real app was opened, used and photographed.

`v.on_input` and `v.on_input_masked` belong to the node that was just closed: write them after the container, never first inside it, where they silently do nothing. `v.on_click`, `v.cursor` and `v.describe_*` are the other way round.
