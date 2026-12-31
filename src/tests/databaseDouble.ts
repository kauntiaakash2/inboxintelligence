import { vi } from 'vitest'
import type { Entry } from '../repositories/mailCache/contracts'

// In-memory port double. The browser suite owns real IndexedDB behavior.
// Unlike a real transaction it cannot roll back.
export const data = {
  controls: new Map<string, unknown>(),
  entries: new Map<string, Entry>(),
}
const double = {
  databaseName: 'synthetic',
  connect: async () => ({ close: vi.fn() }),
  request: async (value: unknown) => structuredClone(value),
  transaction: async (
    _db: unknown,
    _mode: string,
    fn: (stores: unknown) => Promise<unknown>,
  ) => {
    const { controls, entries } = data
    const rows = (key: string) =>
      [...entries.values()].filter((e) => e.partition === key)
    const save = (e: Entry) => {
      entries.set(e.partition + e.id, structuredClone(e))
    }
    return fn({
      control: {
        get: (k: string) => controls.get(k),
        getAll: () => [...controls.values()],
        put: (r: { key: string }) => {
          controls.set(r.key, structuredClone(r))
        },
        delete: (k: string) => controls.delete(k),
        clear: () => controls.clear(),
      },
      entries: {
        count: (k: string) => rows(k).length,
        getAll: rows,
        getAllKeys: (k: string) => rows(k).map((r) => [r.partition, r.id]),
        get: ([key, id]: string[]) => entries.get(String(key) + id),
        put: save,
        add: save,
        delete: (key: string | string[]) => {
          if (Array.isArray(key)) return entries.delete(key.join(''))
          for (const e of rows(key)) entries.delete(e.partition + e.id)
        },
        clear: () => entries.clear(),
      },
    })
  },
}
export const { databaseName, connect, request, transaction } = double
