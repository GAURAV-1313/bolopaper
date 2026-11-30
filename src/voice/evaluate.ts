// Reads a photo of one answer sheet: the server's vision model suggests marks against the answer
// key. These are suggestions only. They go through the same marks engine as spoken marks, so the
// maximum-mark checks, the read-back and the teacher's "haan" all still apply.
import { numbered, type Paper } from '../engine/paper'

export interface Suggestion { n: number; attempted: boolean; marks: number; reason: string }
export interface SheetReading { ok: true; items: Suggestion[]; note: string | null } 
export interface SheetError { ok: false; error: string }

/** Shrink the photo in the browser first: faster to send and cheaper to read. */
async function toJpeg(file: File, maxSide = 1600): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

export async function readSheet(file: File, paper: Paper): Promise<SheetReading | SheetError> {
  let image: string
  try { image = await toJpeg(file) } catch { return { ok: false, error: 'That file is not a photo I can open. Use a JPG or PNG.' } }
  const questions = numbered(paper).map(x => ({
    n: x.n, type: x.q.type, marks: x.item.marks, text: x.q.text.en,
    options: x.q.options?.map(o => o.en), answer: x.q.pairs ? `Correct matches: ${x.q.pairs.map(p => `${p.left.en} → ${p.right.en}`).join('; ')}` : x.q.answer.en,
    steps: x.q.steps?.map(s => ({ marks: s.marks, text: s.text.en })),
  }))
  try {
    const r = await fetch('/api/evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, questions }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return { ok: false, error: j.error ?? 'Could not read the photo. Say the marks instead.' }
    if (!j.readable) return { ok: false, error: j.note || 'I could not read an answer sheet in that photo. Try a clearer photo, or say the marks.' }
    return { ok: true, items: j.items, note: j.note }
  } catch {
    return { ok: false, error: 'Could not reach the server. Say the marks instead.' }
  }
}

/** The suggestions as one marks line for the engine: "Q1 1, Q2 0, Q3 1.5". */
export const asMarksLine = (items: Suggestion[]) => items.map(i => `Q${i.n} ${i.marks}`).join(', ')

/** What BoloPaper says after reading a sheet: the total, where marks were lost, and what to do next. */
export function sheetReply(items: Suggestion[], roll: number, name: string, max: Record<number, number>, lang: 'en' | 'hi'): string {
  const tot = items.reduce((s, i) => s + i.marks, 0)
  const outOf = Object.values(max).reduce((s, v) => s + v, 0)
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
  const lost = items.filter(i => i.marks < (max[i.n] ?? 0)).sort((a, b2) => (max[b2.n] - b2.marks) - (max[a.n] - a.marks)).slice(0, 2)
  const missing = items.filter(i => !i.attempted).map(i => `Q${i.n}`)
  const first = name.split(' ')[0]
  if (lang === 'hi') {
    const where = lost.length ? ` मार्क्स ${lost.map(i => `Q${i.n} में`).join(' और ')} कटे: ${lost.map(i => i.reason).join('; ')}.` : ' सारे सवाल पूरे सही लगे।'
    const skip = missing.length ? ` ${missing.join(', ')} कॉपी में नहीं मिला, एक बार देख लीजिए।` : ''
    return `${first} (रोल ${roll}) की कॉपी देख ली, ${outOf} में से ${fmt(tot)} बनते हैं।${where}${skip} दाईं तरफ़ मार्क्स देखिए, कुछ बदलना हो तो बोलिए, नहीं तो “हाँ” बोलकर सेव कर दीजिए।`
  }
  const where = lost.length ? ` Marks were lost on ${lost.map(i => `Q${i.n}`).join(' and ')}: ${lost.map(i => i.reason.replace(/\.$/, '')).join('; ')}.` : ' Every answer looks fully right.'
  const skip = missing.length ? ` I couldn't find ${missing.join(', ')} on the sheet, so please check.` : ''
  return `I've checked ${first}'s copy (roll ${roll}): ${fmt(tot)} out of ${outOf}.${where}${skip} Look over the marks, tell me any change, or say “haan” to save.`
}
