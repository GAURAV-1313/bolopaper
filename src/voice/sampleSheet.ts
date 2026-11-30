// A made-up student's answer sheet for the open paper, drawn in a handwriting font on ruled paper.
// For trying photo checking without a real copy: most answers come from the answer key, and a few
// are wrong, half done or skipped on purpose, so the suggested marks are worth checking.
import { matchOrder, type Bilingual } from '../data/bank'
import { CLASS } from '../engine/marks'
import { numbered, rng, type Numbered, type Paper } from '../engine/paper'

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi']
const letter = (i: number) => String.fromCharCode(97 + i)

type Slip = 'right' | 'wrong' | 'half' | 'skip'

/** Which answers go wrong: a different mix for every roll number, the same every time for that roll. */
function slips(list: Numbered[], roll: number): Slip[] {
  const r = rng(roll * 7919 + list.length)
  const out: Slip[] = list.map(() => 'right')
  const pick = (ok: (x: Numbered) => boolean, s: Slip) => {
    const free = list.map((x, i) => i).filter(i => out[i] === 'right' && ok(list[i]))
    if (free.length) out[free[Math.floor(r() * free.length)]] = s
  }
  pick(x => x.q.type === 'mcq' || x.q.type === 'fill', 'wrong')
  pick(x => x.q.type === 'match', 'half')
  pick(x => ['short', 'numerical', 'long'].includes(x.q.type), 'half')
  if (list.length > 6) pick(x => x.q.type !== 'match', r() < 0.5 ? 'wrong' : 'skip')
  list.forEach((x, i) => { if (x.q.source === 'teacher') out[i] = 'skip' }) // no model answer to copy from
  return out
}

function answerFor(x: Numbered, slip: Slip, t: (b: Bilingual) => string, r: () => number): string | null {
  const q = x.q
  if (slip === 'skip') return null
  if (q.options && q.answerIndex !== undefined) {
    const i = slip === 'wrong' ? (q.answerIndex + 1 + Math.floor(r() * 3)) % q.options.length : q.answerIndex
    return `(${letter(i)}) ${t(q.options[i])}`
  }
  if (q.pairs) {
    const order = matchOrder(q)
    const got = q.pairs.map((_, i) => order.indexOf(i))
    if (slip !== 'right' && got.length > 1) [got[0], got[1]] = [got[1], got[0]] // two pairs mixed up
    return got.map((g, i) => `(${ROMAN[i]}) - (${letter(g)})`).join(',  ')
  }
  const full = t(q.answer)
  if (q.type === 'fill') {
    if (slip !== 'wrong') return full
    // a wrong word a child might write: another word from the same sentence
    const words = t(q.text).replace(/_{3,}/g, ' ').split(/[\s,.;:!?।()]+/).filter(w => w.length > 3 && w.toLowerCase() !== full.toLowerCase())
    return words.sort((a, b) => b.length - a.length)[0] ?? '—'
  }
  if (slip === 'wrong') return full.split(/(?<=[.।!?])\s+/)[0].split(' ').slice(0, 5).join(' ') + '…'
  if (slip === 'half') {
    const parts = full.split(/(?<=[.।!?;])\s+/)
    return parts.length > 1 ? parts.slice(0, Math.ceil(parts.length / 2)).join(' ') : full.split(' ').slice(0, Math.ceil(full.split(' ').length / 2)).join(' ')
  }
  return full
}

/** Draws the sheet and returns it as a PNG, ready to upload with "Check a photo". */
export async function sampleSheet(paper: Paper, roll: number, name: string): Promise<Blob> {
  await document.fonts.load('28px Kalam').catch(() => {})
  const hi = paper.meta.lang === 'hi'
  const t = (b: Bilingual) => (hi ? b.hi : b.en)
  const list = numbered(paper)
  const plan = slips(list, roll)
  const r = rng(roll * 31 + 5)
  const lines: { n?: number; text: string }[] = list.map((x, i) => ({ n: x.n, text: answerFor(x, plan[i], t, r) ?? '' })).filter(l => l.text)

  const W = 1100, M = 110, top = 210
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  // Fit everything on one page: shrink the writing until it fits an A4-shaped sheet.
  let size = 30, wrapped: { n?: number; rows: string[] }[] = []
  for (; size >= 18; size -= 2) {
    g.font = `${size}px Kalam, cursive`
    wrapped = lines.map(l => ({ n: l.n, rows: wrap(g, l.text, W - M - 50 - 60) }))
    const h = top + wrapped.reduce((s, l) => s + l.rows.length * size * 1.55 + size * 0.5, 0) + 60
    if (h <= W * 1.414) break
  }
  const lh = size * 1.55
  c.width = W
  c.height = Math.round(W * 1.414)

  // ruled paper with a red margin
  g.fillStyle = '#fbf8f0'; g.fillRect(0, 0, c.width, c.height)
  g.strokeStyle = 'rgba(70, 110, 190, 0.28)'; g.lineWidth = 1.2
  for (let y = top - 8; y < c.height - 20; y += lh) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  g.strokeStyle = 'rgba(210, 60, 60, 0.55)'; g.lineWidth = 2
  g.beginPath(); g.moveTo(M - 18, 0); g.lineTo(M - 18, c.height); g.stroke()

  // header, as a student writes it
  const ink = '#1d3c8c'
  g.fillStyle = ink
  g.font = `700 ${Math.round(size * 1.05)}px Kalam, cursive`
  const subj = paper.meta.subjectLabel[hi ? 'hi' : 'en']
  g.fillText(hi ? `नाम: ${name}` : `Name: ${name}`, M, 70)
  g.fillText(hi ? `अनुक्रमांक: ${roll}` : `Roll No: ${roll}`, W - 330, 70)
  g.font = `${Math.round(size * 0.95)}px Kalam, cursive`
  g.fillText(hi ? `कक्षा ${paper.meta.classLevel}-${CLASS.section}   ${subj}   ${paper.meta.title}` : `Class ${paper.meta.classLevel}-${CLASS.section}   ${subj}   ${paper.meta.title}`, M, 122)
  g.strokeStyle = ink; g.lineWidth = 2
  g.beginPath(); g.moveTo(M, 145); g.lineTo(W - 70, 147); g.stroke()

  // answers
  let y = top + lh - 16
  g.font = `${size}px Kalam, cursive`
  for (const l of wrapped) {
    g.save()
    g.translate(0, y); g.rotate((r() - 0.5) * 0.006); g.translate(0, -y) // a hand never writes quite straight
    g.font = `700 ${size}px Kalam, cursive`
    g.fillText(hi ? `उ${l.n}.` : `Ans ${l.n}.`, M - 4 + r() * 4, y)
    g.font = `${size}px Kalam, cursive`
    l.rows.forEach((row, k) => g.fillText(row, M + (hi ? 60 : 88) + r() * 3, y + k * lh))
    g.restore()
    y += l.rows.length * lh + size * 0.5
  }
  return await new Promise<Blob>((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('Could not draw the sheet'))), 'image/png'))
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/)
  const rows: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (g.measureText(next).width > width && cur) { rows.push(cur); cur = w } else cur = next
  }
  if (cur) rows.push(cur)
  return rows
}
