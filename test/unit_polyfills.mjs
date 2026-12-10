// Correctness check for extension/polyfills.js without a browser: load it into a fresh V8 realm
// whose native versions have been deleted, then compare against the natives of this Node.
// Needs a Node recent enough to ship all of these built-ins natively.
// usage: node test/unit_polyfills.mjs
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(resolve(here, '..', 'extension', 'polyfills.js'), 'utf8')

const ctx = vm.createContext({URL, AbortController, AbortSignal, Request, Response, Blob, console})
vm.runInContext(
  `delete Promise.withResolvers; delete Object.groupBy; delete Map.groupBy; delete Array.fromAsync;
   for (const m of ['union','intersection','difference','symmetricDifference','isSubsetOf','isSupersetOf','isDisjointFrom']) delete Set.prototype[m];`,
  ctx,
)
// Host classes are shared with this realm, so swap their natives out and restore afterwards.
const saved = {
  any: AbortSignal.any,
  canParse: URL.canParse,
  parse: URL.parse,
  reqBytes: Request.prototype.bytes,
  resBytes: Response.prototype.bytes,
  blobBytes: Blob.prototype.bytes,
}
delete AbortSignal.any
delete URL.canParse
delete URL.parse
delete Request.prototype.bytes
delete Response.prototype.bytes
delete Blob.prototype.bytes
assert.equal(vm.runInContext('typeof Promise.withResolvers', ctx), 'undefined')

vm.runInContext(src, ctx)
const P = {
  any: AbortSignal.any,
  canParse: URL.canParse,
  parse: URL.parse,
  reqBytes: Request.prototype.bytes,
  blobBytes: Blob.prototype.bytes,
}
Object.assign(AbortSignal, {any: saved.any})
Object.assign(URL, {canParse: saved.canParse, parse: saved.parse})
Request.prototype.bytes = saved.reqBytes
Response.prototype.bytes = saved.resBytes
Blob.prototype.bytes = saved.blobBytes

const run = code => vm.runInContext(code, ctx)
let passed = 0
const check = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

const sets = [
  [[1, 2, 3], [2, 3, 4]],
  [[1, 2, 3, 4, 5], [2]],
  [[], [1]],
  [[1, 2], []],
  [['a', 'b'], ['a', 'b']],
  [[0], [-0]],
]
const methods = ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']
const norm = v => (v instanceof Set || (v && v.constructor && v.constructor.name === 'Set') ? [...v].sort() : v)

await check('Set methods match native (Set and Map arguments)', () => {
  for (const [a, b] of sets) {
    for (const m of methods) {
      const native = new Set(a)[m](new Set(b))
      const shimSet = run(`new Set(${JSON.stringify(a)})`)
      const otherSet = run(`new Set(${JSON.stringify(b)})`)
      assert.deepEqual(norm(shimSet[m](otherSet)), norm(native), `${m} ${JSON.stringify([a, b])}`)
      // set-like argument: a Map has size/has/keys
      const otherMap = run(`new Map(${JSON.stringify(b.map(x => [x, 1]))})`)
      const nativeMap = new Set(a)[m](new Map(b.map(x => [x, 1])))
      assert.deepEqual(norm(shimSet[m](otherMap)), norm(nativeMap), `${m} map ${JSON.stringify([a, b])}`)
    }
  }
  assert.throws(() => run('new Set([1]).union([1])'), /size is not a number/) // arrays are not set-like
  assert.throws(() => run('Set.prototype.union.call({}, new Set())'))
})

await check('Object.groupBy / Map.groupBy match native', () => {
  const items = [1, 2, 3, 4, 5, 6, -0]
  const shimObj = run(`Object.groupBy(${JSON.stringify(items)}, (x, i) => (x % 2 ? 'odd' : 'even') + (i > 3 ? '!' : ''))`)
  const nativeObj = Object.groupBy(items, (x, i) => (x % 2 ? 'odd' : 'even') + (i > 3 ? '!' : ''))
  assert.deepEqual(JSON.parse(JSON.stringify(shimObj)), JSON.parse(JSON.stringify(nativeObj)))
  assert.equal(Object.getPrototypeOf(shimObj), null)
  const shimMap = run(`[...Map.groupBy([1, 2, 3, -0, 0], x => x === 0 ? -0 : x % 2)]`)
  const nativeMap = [...Map.groupBy([1, 2, 3, -0, 0], x => (x === 0 ? -0 : x % 2))]
  assert.deepEqual(JSON.parse(JSON.stringify(shimMap)), JSON.parse(JSON.stringify(nativeMap)))
})

await check('Promise.withResolvers resolves and rejects', async () => {
  const r = run('Promise.withResolvers()')
  r.resolve(42)
  assert.equal(await r.promise, 42)
  const r2 = run('Promise.withResolvers()')
  r2.reject(new Error('x'))
  await assert.rejects(r2.promise, /x/)
})

await check('Array.fromAsync: async iterable, sync iterable of promises, array-like, mapfn', async () => {
  assert.deepEqual([...(await run('Array.fromAsync((async function*(){ yield 1; yield 2 })())'))], [1, 2])
  assert.deepEqual([...(await run('Array.fromAsync([Promise.resolve(1), 2])'))], [1, 2])
  assert.deepEqual([...(await run('Array.fromAsync({length: 2, 0: "a", 1: Promise.resolve("b")})'))], ['a', 'b'])
  assert.deepEqual([...(await run('Array.fromAsync([1, 2], async (x, i) => x * 10 + i)'))], [10, 21])
  await assert.rejects(run('Array.fromAsync([1], 5)'))
})

await check('URL.canParse / URL.parse', () => {
  assert.equal(P.canParse('https://a.b/c'), true)
  assert.equal(P.canParse('/c'), false)
  assert.equal(P.canParse('/c', 'https://a.b'), true)
  assert.equal(P.parse('nope'), null)
  assert.equal(P.parse('/x', 'https://a.b/y').href, 'https://a.b/x')
})

await check('AbortSignal.any', () => {
  const a = new AbortController()
  const b = new AbortController()
  const s = P.any([a.signal, b.signal])
  assert.equal(s.aborted, false)
  b.abort('why')
  assert.equal(s.aborted, true)
  assert.equal(s.reason, 'why')
  const pre = new AbortController()
  pre.abort('early')
  assert.equal(P.any([new AbortController().signal, pre.signal]).reason, 'early')
})

await check('Request/Blob bytes', async () => {
  const req = new Request('https://a.b/', {method: 'POST', body: 'hi'})
  assert.deepEqual([...(await P.reqBytes.call(req))], [104, 105])
  assert.deepEqual([...(await P.blobBytes.call(new Blob(['ok'])))], [111, 107])
})

console.log(`\n${passed} checks passed`)
