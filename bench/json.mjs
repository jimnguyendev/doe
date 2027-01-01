// node bench/json.mjs orders 100 > orders.json     about 100 MB of orders
// node bench/json.mjs schema 20 > schema.json      about 20 MB of one JSON Schema
const [kind, size] = [process.argv[2], Number(process.argv[3]) * 1e6];
let seed = 7;
const any = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const WORDS = 'order customer address status paid shipping price quantity district city email phone note created cancelled sku'.split(' ');
const word = () => WORDS[any(WORDS.length)];
const words = (n) => Array.from({ length: n }, word).join(' ');

const order = (i) => ({
  id: `ord_${String(i).padStart(8, '0')}`, status: word(), total: any(1e7), paid: any(2) === 0,
  customer: { id: i, name: words(3), tier: any(3) ? 'gold' : null, tags: [word(), word()] },
  items: Array.from({ length: 1 + any(3) }, () => ({ sku: word().toUpperCase(), quantity: 1 + any(9), price: any(1e6) / 100 })),
  note: 'Deliver in office hours, call before "arriving"',
});
const field = () => ({ anyOf: [{ type: 'string', pattern: '^[a-z]+$', maxLength: 64 }, { $ref: `#/$defs/Type${any(1000)}` }] });
const type = () => ({
  type: 'object', description: words(12), required: [word(), word()],
  properties: Object.fromEntries(WORDS.slice(0, 8).map((w) => [w, field()])),
});

const [open, close, one] = kind === 'schema'
  ? ['{"$schema":"https://json-schema.org/draft/2020-12/schema","$defs":{', '}}', (i) => `"Type${i}":${JSON.stringify(type())}`]
  : ['[', ']', (i) => JSON.stringify(order(i))];
let out = open, sent = 0;
for (let i = 0; sent + out.length < size; i++) {
  out += (i ? ',' : '') + one(i);
  if (out.length > 1e6) { process.stdout.write(out); sent += out.length; out = ''; }
}
process.stdout.write(out + close + '\n');
