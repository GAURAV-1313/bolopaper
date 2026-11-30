// Work survives a reload or a dead battery: the paper, its history, every mark and the record are
// kept in this browser, together with the questions they use. Nothing leaves the device.
import { ALL, BANK, BOOK, CHAPTERS, loadPack, type Pack } from './bank'
import type { State } from '../engine/assistant'

const KEY = 'bolopaper.work.v1'

interface Saved { at: string; st: State; pack: Pack }

export function saveWork(st: State) {
  try {
    if (!st.paper && !st.turns.some(t => t.who === 'teacher')) return
    const clean: State = { ...st, fetch: undefined, retry: undefined, turns: st.turns.slice(-60) }
    const pack: Pack = { classLevel: BOOK.classLevel, subject: BOOK.slug, subjectLabel: BOOK.subject, chapters: [...CHAPTERS], questions: [...BANK] }
    // questions the paper, its history or a pending change use, even if another pack is loaded now
    const used = new Set([st.paper, st.pending?.paper, ...st.history].flatMap(p => p?.items.map(i => i.qid) ?? []))
    for (const id of used) { const q = ALL.get(id); if (q && !pack.questions.some(x => x.id === id)) pack.questions.push(q) }
    localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), st: clean, pack } satisfies Saved))
  } catch { /* storage full or blocked: work simply is not kept */ }
}

/** The saved work, with its questions loaded so the paper can find them. Null if there is none. */
export function loadWork(): { st: State; at: string } | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Saved
    if (!s?.st || !s.pack) return null
    loadPack(s.pack)
    for (const q of s.pack.questions) ALL.set(q.id, q)
    return { st: s.st, at: s.at }
  } catch {
    return null
  }
}

export function clearWork() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
