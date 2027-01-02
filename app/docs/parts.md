# Parts

Written by `node app/tools/ui.mjs docs` from the comments in `app/src`. Do not edit.

## Components

### components/button.blood

Button. For something that happens when pressed.
- `.Primary` once per screen, for what the screen is for. `.Framed` for the other things people
  come to do. `.Quiet` for the rest, and for anything that repeats in a row.
- Say what it does in a verb: "Send", "Save", "Copy as curl". Not "OK".
- `hint` is the shortcut, shown inside the button.

```blood
button(mut v, l: doe.tokens.Look, key: str, label: str, b: Button, move msg: Msg)
icon_button(mut v, l: doe.tokens.Look, key: str, symbol: str, label: str, on: bool, move msg: Msg)
icon_small(mut v, l: doe.tokens.Look, key: str, symbol: str, label: str, move msg: Msg)
```

### components/chart.blood

Chart. One measure over time. Put several under each other, all as wide, to compare moments.
- `title` says what is measured, `now` its value at the moment pointed at, or the last one.
- One measure and one scale each. `.Bars` for things that are counted, `.Line` for the rest.
- Give `limit` a name: a dashed line alone says nothing.
- Whoever cannot see it gets `says`. Keep a table of the same numbers near.

```blood
chart(mut v, l: doe.tokens.Look, key: str, w: f32, c: Chart, over: |Option<u64>| -> Msg)
course(mut v, l: doe.tokens.Look, key: str, size: ui.Size, points: Vec<f32>, strong: bool)
```

### components/field.blood

Field. One line of text.
- Framed when it stands alone. `bare` inside something that already has a frame, such as a table
  cell: its own line then stays clear of that frame. `in_box` when the frame around it shows that
  it has the keys, as the address box does.
- `hint` says what goes in, with an example when the format matters: "status == 200".
- `wrong` marks a value that cannot work. Say why next to it.

```blood
field(mut v, l: doe.tokens.Look, key: str, label: str, value: str, f: Field, send: |move str| -> Msg)
seek_field(mut v, l: doe.tokens.Look, key: str, label: str, value: str, f: Field, send: |move str| -> Msg, by: |i64| -> Msg)
held_field(mut v, l: doe.tokens.Look, key: str, label: str, value: str, f: Field, send: |move str| -> Msg, on: Msg, off: Msg, keys: Vec<(ui.KeyIn, Msg)>)
```

### components/frame.blood

Frames. `pane` is where work happens; its line takes colour while it is `held`, which is when keys
go to it. One thing in the window is held at a time. `boxed` groups rows that share lines.

```blood
pane(mut v, l: doe.tokens.Look, key: str, h: ui.Sizing, held: bool, body: |mut ui.View<Msg>| -> ())
boxed(mut v, l: doe.tokens.Look, key: str, body: |mut ui.View<Msg>| -> ())
grouped(mut v, l: doe.tokens.Look, key: str, framed: bool, body: |mut ui.View<Msg>| -> ())
meter(mut v, l: doe.tokens.Look, key: str, w: f32, strong: bool)
picture(mut v, l: doe.tokens.Look, key: str, p: Backdrop, size: ui.Size, room: ui.Size, label: str, about: str)
ground(mut v, l: doe.tokens.Look, key: str, back: Option<Backdrop>, top: Option<Backdrop>, size: ui.Size, band: f32, body: |mut ui.View<Msg>| -> ())
float(mut v, l: doe.tokens.Look, key: str, w: f32, body: |mut ui.View<Msg>| -> ())
emblem(mut v, key: str, p: Backdrop, side: f32)
clipped(mut v, key: str, body: |mut ui.View<Msg>| -> ())
clipped_to(mut v, key: str, h: f32, body: |mut ui.View<Msg>| -> ())
in_corner(mut v, key: str, body: |mut ui.View<Msg>| -> ())
splitter(mut v, key: str, label: str, across: bool, size: f32, moved: |f32, bool| -> Msg)
tells_held(mut v, on: Msg, off: Msg)
```

### components/icon.blood

Icon. A small picture beside a word, or alone in a button. All icons of the window are drawn here.
- `name` is an SF Symbol, which is what the Mac draws. Other systems have none, so there it is the
  shape from `icon_shapes.blood`; add yours in `tools/icons.mjs`.
- `size` is the size of the text it stands beside, `weight` a face such as `ui.FACE_MEDIUM`.

```blood
icon(mut v, key: str, name: str, box: f32, size: f32, weight: u8, ink: ui.Color)
shape(mut v, key: str, name: str, box: f32, size: f32, weight: u8, ink: ui.Color)
```

### components/icon_shapes.blood

The icons of systems without SF Symbols, from Lucide 1.98.0. Its licence is in `art/icons/LICENSE`.
Written by `node tools/icons.mjs`; add an icon there, not here.

```blood

```

### components/menu.blood

Menu. Choices or actions that belong to the thing it opened from.
- A tick for the current choice. The shortcut, when there is one, on the right.
- What destroys goes last, after a rule.

```blood
menu(mut v, l: doe.tokens.Look, key: str, w: f32, most_h: f32, items: Vec<Item<Msg>>, at: u64)
```

### components/notice.blood

Notice. A sentence and what to do about it.
- `bar` is part of a page and stays until answered.
- `card` floats over the window until answered, so that nothing behind it moves.
- `toast` passes by itself and is for what already happened. It may offer one way back.

```blood
bar(mut v, l: doe.tokens.Look, key: str, words: str, bad: bool, actions: |mut ui.View<Msg>| -> ())
card(mut v, l: doe.tokens.Look, key: str, words: str, bad: bool, actions: |mut ui.View<Msg>| -> ())
toast(mut v, l: doe.tokens.Look, key: str, words: str, action: str, move msg: Msg)
```

### components/tabs.blood

Tabs. Switches what one pane shows. At most six, each a noun.
The small text after a name says what is set there, so nothing set is hidden from view.

```blood
tabs(mut v, l: doe.tokens.Look, key: str, items: Vec<Tab>, at: u64, pick: |u64| -> Msg)
tabs_tight(mut v, l: doe.tokens.Look, key: str, items: Vec<Tab>, at: u64, pick: |u64| -> Msg)
tabs_w(mut v, l: doe.tokens.Look, items: Vec<Tab>)
tabs_tight_w(mut v, l: doe.tokens.Look, items: Vec<Tab>)
pane_head(mut v, l: doe.tokens.Look, key: str, body: |mut ui.View<Msg>| -> ())
```

### components/text.blood

Text in the strengths a screen needs. Views say what the words are, never how big or which grey.

```blood
text(mut v, l: doe.tokens.Look, key: str, words: str, as_: Words)
para(mut v, l: doe.tokens.Look, key: str, words: str, as_: Words)
text_line(mut v, l: doe.tokens.Look, key: str, words: str, as_: Words)
method_tag(mut v, l: doe.tokens.Look, key: str, method: str)
rule(mut v, l: doe.tokens.Look, key: str)
rule_v(mut v, l: doe.tokens.Look, key: str)
symbol(mut v, key: str, name: str, ink: ui.Color)
```

### components/toggle.blood

Check and switch. A check for one row among many. A switch for a setting that acts at once.

```blood
check(mut v, l: doe.tokens.Look, key: str, label: str, on: bool, move msg: Msg)
switch(mut v, l: doe.tokens.Look, key: str, label: str, on: bool, move msg: Msg)
```

### components/writing.blood

Writing. Text of several lines: a body, a query, notes. Grows with what is in it.

```blood
writing(mut v, l: doe.tokens.Look, key: str, label: str, doc: ui.SharedDocument, pane: ui.authority.Owner, mono: bool, min_h: f32, send: |move ui.EditorChange| -> Msg)
```

## Blocks

### blocks/address.blood

The address box: method, address and Send, the one thing every request needs.
Names in braces are marked, so a variable is seen as one.

```blood
address(mut v, l: doe.tokens.Look, a: Address, send: |move AddressDo| -> Msg)
```

### blocks/code.blood

Lines of data: numbers on the left, colours from the theme, and room for a plugin's note.
`code_edit` is the same for text being typed.

```blood
line(mut v, l: doe.tokens.Look, ix: u64, line: Line)
fold_line(mut v, l: doe.tokens.Look, ix: u64, line: Line, opens: Opens, label: str, move msg: Msg)
code_edit(mut v, l: doe.tokens.Look, key: str, label: str, hint: str, doc: ui.SharedDocument, pane: ui.authority.Owner, mime: str, w: f32, h: f32, composing: bool, send: |move ui.EditorChange| -> Msg, on: Msg, off: Msg)
```

### blocks/list.blood

The list on the left: section heads, folders, requests, and agents at work.

```blood
section(mut v, l: doe.tokens.Look, key: str, name: str, body: |mut ui.View<Msg>| -> ())
entry(mut v, l: doe.tokens.Look, ix: u64, e: Entry, move on_click: Msg, on_menu: |f32, f32| -> Msg, on_mark: |bool| -> Msg)
carries(mut v, carried: bool, clicked: Msg, moved: |f32| -> Msg, put: Msg, none: Msg)
drop_line(mut v, l: doe.tokens.Look, line: u64, depth: u64)
square(mut v, l: doe.tokens.Look, key: str, name: str, tone: u64)
chip(mut v, l: doe.tokens.Look, key: str, words: str)
agent_row(mut v, l: doe.tokens.Look, ix: u64, who: str, when: str, doing: str, move msg: Msg)
broken_row(mut v, l: doe.tokens.Look, ix: u64, id: str, why: str, move msg: Msg)
```

### blocks/load.blood

A load test: the way users come, what each request took, what failed, and earlier tests.
For requests sent one after another use `ran_row`.

```blood
ways(mut v, l: doe.tokens.Look, key: str, all: Vec<Way>, roomy: bool, pick: |u64| -> Msg)
took_head(mut v, l: doe.tokens.Look, name: str, numbers: Vec<str>, chooses: bool)
took_row(mut v, l: doe.tokens.Look, ix: u64, t: Took, words: (str, str), move open: Msg, move switch_once: Msg)
told_row(mut v, l: doe.tokens.Look, key: str, ix: u64, good: bool, words: str, about: str, end: str, on: bool, move msg: Msg)
verdict(mut v, l: doe.tokens.Look, state: Verdict, words: str, about: str, note: str)
```

### blocks/overlay.blood

Puts a menu or panel over the window at a point. When `closes`, a press anywhere else closes it;
otherwise the window behind stays usable. A closing one covers the window, and with it every key
declared behind it, so Escape is declared here and its other keys belong in `body`.

```blood
overlay(mut v, l: doe.tokens.Look, key: str, x: f32, y: f32, closes: bool, move close: Msg, body: |mut ui.View<Msg>| -> ())
```

### blocks/pairs.blood

Names and values: parameters, headers, form rows, variables. The last row is empty and becomes
real when typed in, so adding never needs a button. A row can be kept without being sent.
`flush` when it fills a pane, which has a frame already.

```blood
pairs(mut v, l: doe.tokens.Look, key: str, rows: Vec<doe.core.Pair>, add: str, flush: bool, send: |move PairEdit| -> Msg, on_menu: |u64, f32, f32| -> Msg)
```

### blocks/panel.blood

What a plugin draws beside a response. It names parts, never colours or sizes, so it looks right
in every theme and cannot pass itself off as the window.

```blood
panel_node(mut v, l: doe.tokens.Look, ix: u64, node: doe.core.PanelNode, send: |str, str| -> Msg)
```

### blocks/results.blood

What the checks and tests said: in a line under the response, or each on its own row.

```blood
results_line(mut v, l: doe.tokens.Look, checks: Vec<doe.core.Check>, w: f32, move msg: Msg)
result_row(mut v, l: doe.tokens.Look, ix: u64, c: doe.core.Check)
ran_row(mut v, l: doe.tokens.Look, ix: u64, r: Ran, move msg: Msg)
```

### blocks/ruler.blood

Ruler. Where the characters of a line of data stand, when not all of them are equally wide.
Latin letters share one width. Chinese, Japanese, Korean and pictures come from other fonts, each
with a width of its own, so places in a line are added up and never multiplied.

```blood
ruler(mut v, font: ui.Font, room: f32)
```

### blocks/strip.blood

The open requests, along the top. Closing one never loses what was typed in it.

```blood
strip(mut v, l: doe.tokens.Look, tabs: Vec<Opened>, open: |u64| -> Msg, close: |u64| -> Msg, menu: |u64, f32, f32| -> Msg)
```

### blocks/talk.blood

A conversation: one row for each message, the newest at the foot. An arrow up went out, an arrow
down came in, and a row without one is a note of Doe's own.
`branch` is a row of a schema, with a box to tick where the field can be chosen.

```blood
said_row(mut v, l: doe.tokens.Look, ix: u64, r: SaidRow, room: f32, move on_click: Msg, on_menu: |f32, f32| -> Msg)
branch(mut v, l: doe.tokens.Look, ix: u64, r: BranchRow, send: |BranchDo| -> Msg)
```

### blocks/theme.blood

A theme to pick, shown in its own colours, and one of its colours to change.

```blood
theme_row(mut v, l: doe.tokens.Look, ix: u64, t: doe.core.Theme, on: bool, move msg: Msg)
color_row(mut v, l: doe.tokens.Look, ix: u64, name: str, now: u32, text: str, wrong: bool, send: |move str| -> Msg)
theme_card(mut v, l: doe.tokens.Look, ix: u64, t: doe.core.Theme, on: bool, move msg: Msg)
```

### blocks/titlebar.blood

The title bar of a window the system gives none, which is GNOME on Wayland. Three buttons at the
top right, edges to size the window by, and a line around it.
- It lies over the strip of open requests, which keeps `BUTTONS_W` free for it.
- On Windows pkg/ui draws the buttons and the edges. They take `SYSTEM_BUTTONS`.

```blood
window_buttons(mut v, l: doe.tokens.Look, key: str, maximized: bool, over_picture: bool, move minimize: Msg, move maximize: Msg, move close: Msg)
system_buttons_ground(mut v, l: doe.tokens.Look, key: str)
window_grip(mut v, l: doe.tokens.Look, h: f32, drag: Msg)
window_twice(mut v, h: f32, twice: Msg)
window_edges(mut v, l: doe.tokens.Look, key: str, take: |u64| -> Msg)
```
