// Asks the server for questions the bank does not have yet. The server writes them once with a
// language model, stores them, and returns the whole stored pack for that class and subject.
import { builtinCounts, loadPack, packKey, type Pack } from '../data/bank'
import type { Need } from '../engine/assistant'

export async function fetchPack(need: Need): Promise<boolean> {
  const ac = new AbortController()
  const t = window.setTimeout(() => ac.abort(), 80_000)
  try {
    const builtin = packKey(need.classLevel, need.subject) === '8-science' ? builtinCounts() : undefined
    const r = await fetch('/api/corpus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...need, builtin }), signal: ac.signal })
    if (!r.ok) return false
    const j = await r.json() as { pack: Pack }
    // Another class or subject with nothing stored and nothing written is a failure, not an empty bank.
    if (!j.pack?.questions?.length && !builtin) return false
    loadPack(j.pack)
    return true
  } catch {
    return false
  } finally {
    window.clearTimeout(t)
  }
}
