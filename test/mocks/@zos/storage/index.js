// Backing store is module-level so every `new LocalStorage()` (no custom
// path) shares state, same as the real device where they all hit the same
// default file.
//
// Real LocalStorage keeps the whole file in memory for the lifetime of the
// instance; setItem writes from that snapshot. Reproduce that here, otherwise
// the tests cannot catch a module-level instance going stale in the widget's
// separate bundle while the app keeps editing the same alarms.
const backing = new Map()
const instances = new Set()

function clone(value) {
  if (value === undefined) return undefined
  return JSON.parse(JSON.stringify(value))
}

export class LocalStorage {
  constructor(path = 'default') {
    this._path = path
    if (!backing.has(path)) backing.set(path, {})
    this._data = clone(backing.get(path))
    instances.add(this)
  }

  getItem(key, defaultValue) {
    return key in this._data ? clone(this._data[key]) : defaultValue
  }

  setItem(key, value) {
    this._data[key] = clone(value)
    backing.set(this._path, clone(this._data))
  }

  removeItem(key) {
    const existed = key in this._data
    delete this._data[key]
    backing.set(this._path, clone(this._data))
    return existed
  }

  clear() {
    this._data = {}
    backing.set(this._path, {})
  }
}

// Clears the contents of each backing path in place and drops every live
// instance's in-memory snapshot, matching a process restart: module-level
// instances (diagnostics) and per-operation handles alike start empty.
export function __resetAllMockStorage() {
  for (const path of backing.keys()) {
    backing.set(path, {})
  }
  for (const instance of instances) {
    instance._data = {}
  }
}
