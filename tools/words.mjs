import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const blood = (dir) => readdirSync(join(ROOT, dir), { recursive: true })
  .filter((f) => /\.(blood|c)$/.test(f) && !f.endsWith('_tests.blood') && !f.startsWith('gallery')).map((f) => join(ROOT, dir, f));

function literals(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    const quote = /^'(\\.|[^\\'])'/.exec(src.slice(i, i + 4));
    if (quote) { i += quote[0].length; continue; }
    if (src[i] !== '"') { i++; continue; }
    const said = /\bsay\($/.test(src.slice(Math.max(0, i - 8), i));
    const line = src.slice(0, i).split('\n').length;
    let text = '';
    i++;
    while (i < src.length && src[i] !== '"') {
      if (src[i] === '\\') { text += { n: '\n', t: '\t' }[src[i + 1]] ?? src[i + 1]; i += 2; continue; }
      if (src.startsWith('${', i)) {
        const from = (i += 2);
        for (let deep = 1; deep > 0; i++) {
          if (src[i] === '"') { i++; while (src[i] !== '"') i += src[i] === '\\' ? 2 : 1; } else if (src[i] === '{') deep++; else if (src[i] === '}') deep--;
        }
        out.push(...literals(src.slice(from, i - 1)).map((l) => ({ ...l, line })));
        text += '{}';
        continue;
      }
      const name = /^\$[A-Za-z_]\w*(\.[a-z_]\w*)*/.exec(src.slice(i, i + 80));
      if (name) { text += '{}'; i += name[0].length; continue; }
      text += src[i++];
    }
    i++;
    out.push({ text, said, line });
  }
  return out;
}

// What stays English: files only for the command line, Linux or Windows, then single sentences.
const ENGLISH_FILES = /core\/src\/(pack|window|secrets_linux|secrets_windows|system_windows)\./;
const ENGLISH = new Set([
  '{} Install xdg-utils, which has the program xdg-open.',
  '{} is {}, which is not a full path. Start it with a {}.',
  'Doe cannot keep secrets on {} yet, so {} was neither read nor kept.',
  'Doe has no sandbox for plugins on {} yet, so the plugin {} was not run.',
  'This login has no user, and Windows would use your own account. Fill in the user.',
  'Doe needs libcurl 7.87 or newer.',
  'Client certificates do not work on Windows yet, so this request was not sent. Take the certificate out of its options to send it without one.',
  'Takes the id of the first post, which the next request uses.',
  '{} is not {}.',
  'It gets {}.',
  'Lorem ipsum {{${}}} dolor sit {{${}}} amet {{${}}}.',
  'The plugin {} has no folder, so there is nothing to approve. Read it with plugins_in.',
]);
const shown = (file) => /^(app\/src|core\/src|graph|proto|script|talk|wire)\//.test(file) && !ENGLISH_FILES.test(file);
const sentence = (t) => /^([A-Z]|\{\})[^]* [^]*[.?]$/.test(t) && !ENGLISH.has(t);

const all = new Map();
for (const file of ['app/src', 'core/src', 'graph', 'load', 'proto', 'script', 'talk', 'wire', 'art'].flatMap(blood)) {
  for (const l of literals(readFileSync(file, 'utf8'))) {
    if (file.endsWith('.c')) l.text = l.text.replace(/%[.\d]*(z|l)*[sdu]/g, '{}');
    if (!l.said) l.text = l.text.trimEnd();
    const old = all.get(l.text);
    const needed = shown(file.slice(ROOT.length)) && sentence(l.text);
    all.set(l.text, { said: l.said || old?.said, needed: needed || old?.needed, at: l.said || (needed && !old?.needed) || !old ? `${file.slice(ROOT.length)}:${l.line}` : old.at });
  }
}

for (const m of readFileSync(join(ROOT, 'core/src/theme.blood'), 'utf8').matchAll(/r##"name = "([^"]+)"/g)) all.set(m[1], { said: false, at: 'core/src/theme.blood' });

const shapes = [...all.keys()].filter((t) => t.includes('{}') && t.replaceAll('{}', '').length >= 8)
  .map((t) => new RegExp(`^${t.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^]*')}$`));
const isOne = (t) => all.has(t) || shapes.some((s) => s.test(t)) || (/^(Tab|ran)\b/.test(t) && [...all.keys()].some((k) => k.startsWith(t.split('{}')[0].trim())));
const isSaid = (t) => isOne(t) || t.split(/(?<=\.) /).every(isOne);

for (const [file, from] of [['core/src/theme.blood', 'const COLORS'], ['app/src/features/request/controller.blood', 'const SNIPPETS:'], ['app/src/features/request/controller.blood', 'const SNIPPETS_BEFORE']]) {
  const src = readFileSync(join(ROOT, file), 'utf8'), at = src.indexOf(from), table = src.slice(at, src.indexOf('\n]', at));
  const which = from.includes('COLORS') ? 2 : 1;
  for (const m of table.matchAll(/^\s*\("((?:\\.|[^"\\])*)", "((?:\\.|[^"\\])*)"/gm)) all.set(m[which], { said: true, at: file });
}

let bad = 0;
const built = (t, words) => t === 'language' || (t.endsWith('{}') && words.has(t.slice(0, -2)));
const holes = (t) => t.split('{}').length;
for (const file of readdirSync(join(ROOT, 'art/words')).filter((f) => f.endsWith('.toml'))) {
  const words = new Map(); words.set("language", { to: "", n: 0 });
  for (const [n, row] of readFileSync(join(ROOT, 'art/words', file), 'utf8').split('\n').entries()) {
    const m = /^"((?:\\.|[^"\\])*)"\s*=\s*"((?:\\.|[^"\\])*)"\s*$/.exec(row);
    if (row.trim() && !/^\s*#|^language = /.test(row) && !m) { bad++; console.log(`${file}: line ${n + 1} cannot be read`); }
    if (m && words.has(JSON.parse(`"${m[1]}"`))) { bad++; console.log(`${file}: line ${n + 1} says "${m[1]}" a second time, and then the window speaks English`); }
    if (m) words.set(JSON.parse(`"${m[1]}"`), { to: JSON.parse(`"${m[2]}"`), n: n + 1 });
  }
  const say = (what) => { bad++; console.log(`${file}: ${what}`); };
  for (const [text, { said, needed, at }] of all) if ((needed || (said && /[A-Za-z]{2}|^[,.] $/.test(text))) && !words.has(text) && !built(text, words)) say(`missing "${text}" (${at})`);
  for (const [from, { to, n }] of words) {
    if (!n) continue;
    if (holes(from) !== holes(to)) say(`line ${n} has a different number of {}`);
    if (!isSaid(from)) say(`line ${n} is not said anywhere: "${from}"`);
  }
  console.log(`${file}: ${words.size} sentences`);
}
process.exit(bad ? 1 : 0);
