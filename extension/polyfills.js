/*
 * Built-ins that github.com now calls without a fallback, shimmed for older Chromium browsers.
 * Runs in the page's own JS world (manifest "world": "MAIN") at document_start,
 * i.e. before any GitHub script. Every shim installs only when the native one is missing.
 * Numbers in brackets: first Chrome version that ships the built-in natively.
 *
 * Removed from github/browser-support in PR #127 (2026-12-09):
 *   Promise.withResolvers (119), Object.groupBy / Map.groupBy (117), Set methods (122)
 * Required by the raised baseSupport floor (same change set), so GitHub may now use them unshimmed:
 *   AbortSignal.any (116), URL.canParse (120), URL.parse (126), Request/Response/Blob#bytes (132)
 * Also shimmed: Array.fromAsync (121).
 * Not shimmed here because GitHub still polyfills them itself: Promise.try, Iterator helpers.
 */
;(() => {
  'use strict'

  const define = (target, name, value) => {
    if (!target || name in target) return
    Object.defineProperty(target, name, {value, writable: true, configurable: true, enumerable: false})
  }

  const toPropertyKey = key => (typeof key === 'symbol' ? key : String(key))

  const requireCallable = (fn, what) => {
    if (typeof fn !== 'function') throw new TypeError(`${what} is not a function`)
  }

  // ---- Promise.withResolvers -------------------------------------------------
  define(Promise, 'withResolvers', function withResolvers() {
    let resolve
    let reject
    const promise = new this((res, rej) => {
      resolve = res
      reject = rej
    })
    return {promise, resolve, reject}
  })

  // ---- Object.groupBy / Map.groupBy ------------------------------------------
  define(Object, 'groupBy', function groupBy(items, callbackfn) {
    requireCallable(callbackfn, 'callbackfn')
    const groups = Object.create(null)
    let k = 0
    for (const value of items) {
      const key = toPropertyKey(callbackfn(value, k++))
      if (Object.prototype.hasOwnProperty.call(groups, key)) groups[key].push(value)
      else groups[key] = [value]
    }
    return groups
  })

  define(Map, 'groupBy', function groupBy(items, callbackfn) {
    requireCallable(callbackfn, 'callbackfn')
    const groups = new Map()
    let k = 0
    for (const value of items) {
      let key = callbackfn(value, k++)
      if (key === 0) key = 0 // normalise -0
      const bucket = groups.get(key)
      if (bucket) bucket.push(value)
      else groups.set(key, [value])
    }
    return groups
  })

  // ---- Set methods -----------------------------------------------------------
  const setHas = Set.prototype.has
  const setSize = Object.getOwnPropertyDescriptor(Set.prototype, 'size').get

  const thisSet = s => {
    setSize.call(s) // throws TypeError when `this` is not a Set
    return s
  }

  const getSetRecord = other => {
    if (other === null || (typeof other !== 'object' && typeof other !== 'function')) {
      throw new TypeError('Set operation argument must be an object')
    }
    const numSize = Number(other.size)
    if (Number.isNaN(numSize)) throw new TypeError("Set operation argument's size is not a number")
    const size = Math.trunc(numSize)
    if (size < 0) throw new RangeError("Set operation argument's size is negative")
    const has = other.has
    requireCallable(has, "argument's has")
    const keys = other.keys
    requireCallable(keys, "argument's keys")
    return {size, has: v => Boolean(has.call(other, v)), keys: () => keys.call(other)}
  }

  // Walks rec.keys(); stop early by returning true from fn (closes the iterator).
  const eachKey = (rec, fn) => {
    const iterator = rec.keys()
    if (iterator === null || typeof iterator !== 'object') throw new TypeError('keys() did not return an object')
    const next = iterator.next
    for (;;) {
      const step = next.call(iterator)
      if (step === null || typeof step !== 'object') throw new TypeError('iterator result is not an object')
      if (step.done) return
      let value = step.value
      if (value === 0) value = 0
      if (fn(value) === true) {
        if (typeof iterator.return === 'function') iterator.return()
        return
      }
    }
  }

  const setMethods = {
    union(other) {
      const rec = getSetRecord(other)
      const result = new Set(thisSet(this))
      eachKey(rec, v => {
        result.add(v)
      })
      return result
    },
    intersection(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      const result = new Set()
      if (self.size <= rec.size) {
        for (const e of Array.from(self)) if (rec.has(e)) result.add(e)
      } else {
        eachKey(rec, v => {
          if (setHas.call(self, v)) result.add(v)
        })
      }
      return result
    },
    difference(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      const result = new Set(self)
      if (self.size <= rec.size) {
        for (const e of Array.from(self)) if (rec.has(e)) result.delete(e)
      } else {
        eachKey(rec, v => {
          result.delete(v)
        })
      }
      return result
    },
    symmetricDifference(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      const result = new Set(self)
      eachKey(rec, v => {
        if (setHas.call(self, v)) result.delete(v)
        else result.add(v)
      })
      return result
    },
    isSubsetOf(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      if (self.size > rec.size) return false
      for (const e of Array.from(self)) if (!rec.has(e)) return false
      return true
    },
    isSupersetOf(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      if (self.size < rec.size) return false
      let ok = true
      eachKey(rec, v => {
        if (!setHas.call(self, v)) {
          ok = false
          return true
        }
      })
      return ok
    },
    isDisjointFrom(other) {
      const self = thisSet(this)
      const rec = getSetRecord(other)
      if (self.size <= rec.size) {
        for (const e of Array.from(self)) if (rec.has(e)) return false
        return true
      }
      let ok = true
      eachKey(rec, v => {
        if (setHas.call(self, v)) {
          ok = false
          return true
        }
      })
      return ok
    },
  }
  for (const name of Object.keys(setMethods)) define(Set.prototype, name, setMethods[name])

  // ---- Array.fromAsync -------------------------------------------------------
  define(Array, 'fromAsync', async function fromAsync(items, mapfn, thisArg) {
    if (mapfn !== undefined) requireCallable(mapfn, 'mapfn')
    if (items == null) throw new TypeError('Array.fromAsync requires an iterable or array-like')
    const out = []
    let k = 0
    const push = async value => {
      out.push(mapfn === undefined ? value : await mapfn.call(thisArg, value, k))
      k++
    }
    if (items[Symbol.asyncIterator] != null || items[Symbol.iterator] != null) {
      for await (const value of items) await push(value)
    } else {
      const len = Math.min(Math.max(Math.trunc(Number(items.length)) || 0, 0), Number.MAX_SAFE_INTEGER)
      for (let i = 0; i < len; i++) await push(await items[i])
    }
    return out
  })

  // ---- AbortSignal.any -------------------------------------------------------
  if (typeof AbortSignal === 'function') {
    define(AbortSignal, 'any', function any(signals) {
      const list = Array.from(signals)
      const controller = new AbortController()
      for (const s of list) {
        if (s.aborted) {
          controller.abort(s.reason)
          return controller.signal
        }
      }
      const onAbort = event => {
        for (const s of list) s.removeEventListener('abort', onAbort)
        controller.abort(event.target.reason)
      }
      for (const s of list) s.addEventListener('abort', onAbort)
      return controller.signal
    })
  }

  // ---- URL.canParse / URL.parse ----------------------------------------------
  define(URL, 'canParse', function canParse(url, base) {
    try {
      new URL(url, base)
      return true
    } catch {
      return false
    }
  })

  define(URL, 'parse', function parse(url, base) {
    try {
      return new URL(url, base)
    } catch {
      return null
    }
  })

  // ---- Body#bytes ------------------------------------------------------------
  function bytes() {
    return this.arrayBuffer().then(buffer => new Uint8Array(buffer))
  }
  if (typeof Request === 'function') define(Request.prototype, 'bytes', bytes)
  if (typeof Response === 'function') define(Response.prototype, 'bytes', bytes)
  if (typeof Blob === 'function') define(Blob.prototype, 'bytes', bytes)
})()
