// A small made-up shop for trying Doe: node examples/shop/server.mjs [port]. Everything lives in memory.
import { createServer } from 'node:http'

const port = Number(process.argv[2] ?? 4600)
const PRICES = { 'TEE-BLK-M': 249000, 'CAP-NVY': 189000, 'TOTE-01': 159000 }
const orders = new Map()
let last = 0

const error = (status, code, message) => ({ status, body: { error: { code, message } } })
const line = ({ sku, quantity }) => ({ sku, quantity, price: PRICES[sku] })

function create(input) {
  if (!Array.isArray(input?.items) || input.items.length === 0) return error(422, 'items_missing', 'An order needs at least one item')
  const unknown = input.items.find((i) => !(i.sku in PRICES))
  if (unknown) return error(422, 'sku_unknown', `There is no product ${unknown.sku}`)
  const items = input.items.map(line)
  const sum = items.reduce((n, i) => n + i.price * i.quantity, 0)
  const discount = input.voucher === 'TET2027' ? Math.round(sum * 0.1) : 0
  const id = `ord_${String(++last).padStart(5, '0')}`
  const order = {
    id, status: 'pending_payment', customer: { id: input.customer_id, name: 'Trần Minh An', tier: 'gold' },
    items, discount, total: sum - discount, currency: 'VND', paid: false, note: input.note ?? null, created_at: new Date().toISOString(),
  }
  orders.set(id, order)
  return { status: 201, body: order }
}

function answer(method, path, headers, input) {
  if (path === '/v1/token') {
    if (input?.password !== 'open-sesame') return error(401, 'wrong_password', 'The password is wrong')
    return { status: 200, body: { access_token: 'shop-demo-token', token_type: 'Bearer', expires_in: 3600 } }
  }
  if (path === '/v1/payments/ipn') return error(500, 'signature_missing', 'vnp_SecureHash was not sent')
  if (headers.authorization !== 'Bearer shop-demo-token') return error(401, 'signed_out', 'Sign in first')
  if (path === '/v1/payments') return { status: 200, body: { order_id: input?.order_id, url: 'https://pay.example/t/8fk20' } }
  if (path === '/v1/orders') return method === 'POST' ? create(input) : { status: 200, body: { data: [...orders.values()].reverse().slice(0, 20), total: orders.size } }
  const order = orders.get(path.match(/^\/v1\/orders\/(\w+)$/)?.[1])
  if (!order) return error(404, 'not_found', `Nothing at ${path}`)
  if (method === 'DELETE') { orders.delete(order.id); return { status: 204 } }
  if (method === 'PATCH') {
    if (!input?.address?.district) return error(422, 'district_missing', 'address.district is required')
    Object.assign(order, input)
  }
  return { status: 200, body: order }
}

createServer(async (req, res) => {
  let text = ''
  for await (const part of req) text += part
  let input = null
  try { input = text ? JSON.parse(text) : null } catch { /* not JSON: each route says what is missing */ }
  const { status, body } = answer(req.method, new URL(req.url, 'http://shop').pathname, req.headers, input)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-request-id': Math.random().toString(36).slice(2, 10) })
  res.end(body ? JSON.stringify(body) : undefined)
}).listen(port, '127.0.0.1', () => console.log(`shop on http://127.0.0.1:${port}`))
