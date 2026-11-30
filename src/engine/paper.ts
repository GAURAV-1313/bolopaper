// The paper is plain data. Every edit is a pure function that returns a new paper plus a diff.
// Totals, numbering and sections are always computed here in code, never by a language model.

import { ALL, BANK, BOOK, DEFAULT_MARKS, type Bilingual, type Level, type QType, type Question } from '../data/bank'

export type PaperLang = 'en' | 'hi' | 'bi'

export interface Item {
  uid: string
  qid: string
  marks: number
}

export interface PaperMeta {
  school: string
  classLevel: number
  subject: string
  subjectLabel: Bilingual
  /** Exam date, as the teacher wrote it. */
  date?: string
  /** Set when the teacher renamed the paper, so the title is the same in both languages. */
  titleEdited?: boolean
  /** Printed as Set A or Set B. Set B has the same questions in another order, with MCQ options shuffled. */
  set?: 'A' | 'B'
  title: string
  durationMin: number
  lang: PaperLang
  chapters: number[]
}

export interface Paper {
  version: number
  meta: PaperMeta
  items: Item[]
}

export interface Counts {
  mcq: number
  fill: number
  match: number
  short: number
  numerical: number
  long: number
}

export interface Spec {
  classLevel: number
  chapters: number[]
  counts: Counts
  totalMarks?: number
  lang: PaperLang
  durationMin?: number
  level?: Level
}

export interface Numbered {
  n: number
  section: string
  sectionIndex: number // 1-based position inside its section
  item: Item
  q: Question
}

export const TYPE_ORDER: QType[] = ['mcq', 'fill', 'match', 'short', 'numerical', 'long']
export const getQ = (id: string) => ALL.get(id)!

let uidCounter = 0
const uid = () => `i${Date.now().toString(36)}${(uidCounter++).toString(36)}`

/** Small seeded random generator so the same request gives the same paper in tests. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const sumCounts = (c: Counts) => TYPE_ORDER.reduce((s, t) => s + c[t] * DEFAULT_MARKS[t], 0)
export const countTotal = (c: Counts) => TYPE_ORDER.reduce((s, t) => s + c[t], 0)

export function numbered(p: Paper): Numbered[] {
  const present = TYPE_ORDER.filter(t => p.items.some(i => getQ(i.qid).type === t))
  const out: Numbered[] = []
  let n = 1
  present.forEach((t, si) => {
    const section = String.fromCharCode(65 + si)
    p.items.filter(i => getQ(i.qid).type === t).forEach((item, k) => {
      out.push({ n: n++, section, sectionIndex: k + 1, item, q: getQ(item.qid) })
    })
  })
  return out
}

export const total = (p: Paper) => p.items.reduce((s, i) => s + i.marks, 0)

const LEVEL_RANK: Record<Level, number> = { easy: 0, medium: 1, hard: 2 }

function pick(
  used: Set<string>, type: QType, chapters: number[], r: () => number,
  opts: { chapter?: number; level?: Level; levelShift?: -1 | 1; from?: Question } = {},
): Question | null {
  let pool = BANK.filter(q => q.type === type && !used.has(q.id) && (opts.chapter ? q.chapter === opts.chapter : chapters.includes(q.chapter)))
  if (opts.levelShift && opts.from) {
    const base = LEVEL_RANK[opts.from.level]
    const shifted = pool.filter(q => Math.sign(LEVEL_RANK[q.level] - base) === opts.levelShift)
    if (!shifted.length) return null
    pool = shifted
  } else if (opts.level) {
    const exact = pool.filter(q => q.level === opts.level)
    if (exact.length) pool = exact
  }
  if (!pool.length) return null
  return pool[Math.floor(r() * pool.length)]
}

export interface BuildResult {
  paper: Paper
  shortfalls: { type: QType; wanted: number; got: number }[]
}

export function buildPaper(spec: Spec, seed = Date.now()): BuildResult {
  const r = rng(seed)
  const used = new Set<string>()
  const items: Item[] = []
  const shortfalls: BuildResult['shortfalls'] = []
  // Spread questions across the chosen chapters in turn, continuing the turn across types,
  // so long answers and numericals don't all land on the first chapter.
  let turn = 0
  for (const type of TYPE_ORDER) {
    const want = spec.counts[type]
    let got = 0
    for (let k = 0; k < want; k++) {
      const ch = spec.chapters[turn++ % spec.chapters.length]
      const q = pick(used, type, spec.chapters, r, { chapter: ch, level: spec.level })
        ?? pick(used, type, spec.chapters, r, { level: spec.level })
      if (!q) break
      used.add(q.id)
      items.push({ uid: uid(), qid: q.id, marks: DEFAULT_MARKS[type] })
      got++
    }
    if (got < want) shortfalls.push({ type, wanted: want, got })
  }
  return {
    paper: {
      version: 1,
      meta: {
        school: 'Government Senior Secondary School',
        classLevel: spec.classLevel,
        subject: BOOK.slug,
        subjectLabel: { ...BOOK.subject },
        title: 'Unit Test',
        durationMin: spec.durationMin ?? defaultDuration(sumCounts(spec.counts)),
        lang: spec.lang,
        chapters: [...spec.chapters].sort((a, b) => a - b),
      },
      items,
    },
    shortfalls,
  }
}

export const defaultDuration = (marks: number) => (marks <= 20 ? 40 : marks <= 40 ? 90 : marks <= 50 ? 120 : 180)

// ───────────── Edits ─────────────

export type EditKind = 'replace' | 'remove' | 'add' | 'setMarks' | 'swap' | 'lang'

export interface Diff {
  kind: EditKind
  before?: Numbered[]
  after?: Numbered[]
  totalBefore: number
  totalAfter: number
  touchedUid?: string
}

export type EditResult = { ok: true; paper: Paper; diff: Diff } | { ok: false; error: EditError }

export type EditError =
  | { code: 'no_such_question'; n: number; count: number }
  | { code: 'none_left'; type: QType; chapter?: number }
  | { code: 'no_level'; dir: 'easier' | 'harder'; n: number }
  | { code: 'marks_range'; marks: number }
  | { code: 'chapter_not_in_pack'; chapter: number }

const bump = (p: Paper, items: Item[], meta = p.meta): Paper => ({ version: p.version + 1, meta, items })
const findN = (p: Paper, uid: string) => numbered(p).find(x => x.item.uid === uid)

function at(p: Paper, n: number): Numbered | EditError {
  const list = numbered(p)
  return list.find(x => x.n === n) ?? { code: 'no_such_question', n, count: list.length }
}

const isErr = (x: unknown): x is EditError => typeof x === 'object' && x !== null && 'code' in x

export function replaceQ(
  p: Paper, n: number,
  opts: { type?: QType; chapter?: number; levelShift?: -1 | 1 }, seed = Date.now(),
): EditResult {
  const cur = at(p, n)
  if (isErr(cur)) return { ok: false, error: cur }
  if (opts.chapter && !BANK.some(q => q.chapter === opts.chapter)) return { ok: false, error: { code: 'chapter_not_in_pack', chapter: opts.chapter } }
  const type = opts.type ?? cur.q.type
  const used = new Set(p.items.map(i => i.qid))
  const chapters = opts.chapter ? [opts.chapter] : p.meta.chapters
  const q = pick(used, type, chapters, rng(seed), {
    chapter: opts.chapter ?? (opts.type ? undefined : cur.q.chapter),
    levelShift: opts.levelShift, from: cur.q,
  }) ?? (opts.chapter || opts.levelShift ? null : pick(used, type, chapters, rng(seed + 1)))
  if (!q) {
    if (opts.levelShift) return { ok: false, error: { code: 'no_level', dir: opts.levelShift < 0 ? 'easier' : 'harder', n } }
    return { ok: false, error: { code: 'none_left', type, chapter: opts.chapter } }
  }
  const sameType = q.type === cur.q.type
  const newItem: Item = { uid: uid(), qid: q.id, marks: sameType ? cur.item.marks : DEFAULT_MARKS[q.type] }
  const items = p.items.map(i => (i.uid === cur.item.uid ? newItem : i))
  const meta = opts.chapter && !p.meta.chapters.includes(opts.chapter)
    ? { ...p.meta, chapters: [...p.meta.chapters, opts.chapter].sort((a, b) => a - b) } : p.meta
  const np = bump(p, items, meta)
  return { ok: true, paper: np, diff: { kind: 'replace', before: [cur], after: [findN(np, newItem.uid)!], totalBefore: total(p), totalAfter: total(np), touchedUid: newItem.uid } }
}

export function removeQ(p: Paper, n: number): EditResult {
  const cur = at(p, n)
  if (isErr(cur)) return { ok: false, error: cur }
  const np = bump(p, p.items.filter(i => i.uid !== cur.item.uid))
  return { ok: true, paper: np, diff: { kind: 'remove', before: [cur], totalBefore: total(p), totalAfter: total(np) } }
}

export function addQ(p: Paper, type: QType, count: number, opts: { chapter?: number } = {}, seed = Date.now()): EditResult {
  if (opts.chapter && !BANK.some(q => q.chapter === opts.chapter)) return { ok: false, error: { code: 'chapter_not_in_pack', chapter: opts.chapter } }
  const r = rng(seed)
  const used = new Set(p.items.map(i => i.qid))
  const added: Item[] = []
  for (let k = 0; k < count; k++) {
    const q = pick(used, type, opts.chapter ? [opts.chapter] : p.meta.chapters, r, { chapter: opts.chapter })
    if (!q) break
    used.add(q.id)
    added.push({ uid: uid(), qid: q.id, marks: DEFAULT_MARKS[type] })
  }
  if (!added.length) return { ok: false, error: { code: 'none_left', type, chapter: opts.chapter } }
  const meta = opts.chapter && !p.meta.chapters.includes(opts.chapter)
    ? { ...p.meta, chapters: [...p.meta.chapters, opts.chapter].sort((a, b) => a - b) } : p.meta
  const np = bump(p, [...p.items, ...added], meta)
  return { ok: true, paper: np, diff: { kind: 'add', after: added.map(a => findN(np, a.uid)!), totalBefore: total(p), totalAfter: total(np), touchedUid: added[added.length - 1].uid } }
}

export function setMarks(p: Paper, n: number, marks: number): EditResult {
  const cur = at(p, n)
  if (isErr(cur)) return { ok: false, error: cur }
  if (!(marks > 0 && marks <= 10) || Math.round(marks * 2) !== marks * 2) return { ok: false, error: { code: 'marks_range', marks } }
  const items = p.items.map(i => (i.uid === cur.item.uid ? { ...i, marks } : i))
  const np = bump(p, items)
  return { ok: true, paper: np, diff: { kind: 'setMarks', before: [cur], after: [findN(np, cur.item.uid)!], totalBefore: total(p), totalAfter: total(np), touchedUid: cur.item.uid } }
}

export function swapQ(p: Paper, a: number, b: number): EditResult {
  const x = at(p, a); if (isErr(x)) return { ok: false, error: x }
  const y = at(p, b); if (isErr(y)) return { ok: false, error: y }
  // Swapping only makes sense inside one section; across sections the board order would break.
  const items = [...p.items]
  const ia = items.findIndex(i => i.uid === x.item.uid)
  const ib = items.findIndex(i => i.uid === y.item.uid)
  ;[items[ia], items[ib]] = [items[ib], items[ia]]
  const np = bump(p, items)
  return { ok: true, paper: np, diff: { kind: 'swap', before: [x, y], after: [findN(np, x.item.uid)!, findN(np, y.item.uid)!], totalBefore: total(p), totalAfter: total(np), touchedUid: x.item.uid } }
}

export function setLang(p: Paper, lang: PaperLang): EditResult {
  const np = bump(p, p.items, { ...p.meta, lang })
  return { ok: true, paper: np, diff: { kind: 'lang', totalBefore: total(p), totalAfter: total(np) } }
}

/** Suggest a pattern that adds up exactly to the requested total, close to a typical school test mix. */
export function suggestPattern(totalMarks: number, allowNumerical = true): Counts | null {
  let best: { c: Counts; score: number } | null = null
  const target: Counts = { fill: 0, match: 0, mcq: 0.25, short: 0.3, numerical: allowNumerical ? 0.15 : 0, long: allowNumerical ? 0.3 : 0.45 }
  for (let mcq = 0; mcq <= 12; mcq++)
    for (let short = 0; short <= 8; short++)
      for (let numerical = 0; numerical <= (allowNumerical ? 4 : 0); numerical++)
        for (let long = 0; long <= 4; long++) {
          const c = { mcq, fill: 0, match: 0, short, numerical, long }
          if (sumCounts(c) !== totalMarks) continue
          const score = TYPE_ORDER.reduce((s, t) => s + Math.abs((c[t] * DEFAULT_MARKS[t]) / totalMarks - target[t]), 0)
          if (!best || score < best.score) best = { c, score }
        }
  return best?.c ?? null
}

/** How many questions of each type the demo bank can give for these chapters. */
export function available(chapters: number[]): Counts {
  const c: Counts = { mcq: 0, fill: 0, match: 0, short: 0, numerical: 0, long: 0 }
  for (const q of BANK) if (chapters.includes(q.chapter)) c[q.type]++
  return c
}

/** The teacher's own dictated question. Its section comes from its marks and wording. */
export function ownType(text: string, marks?: number): QType {
  if (/_{3,}|\bblank\b|रिक्त/i.test(text)) return 'fill'
  if (marks !== undefined && marks >= 4) return 'long'
  if (marks === 3 && /\d/.test(text)) return 'numerical'
  return 'short'
}

export function addOwnQ(p: Paper, text: string, marks?: number, seed = Date.now()): EditResult {
  return addOwnQs(p, [{ text, marks }], seed)
}

/** Several of the teacher's own questions, dictated together ("1. … 2. … 3. …"), added as one change. */
export function addOwnQs(p: Paper, list: { text: string; marks?: number }[], seed = Date.now()): EditResult {
  const items: Item[] = []
  for (const [k, { text, marks }] of list.entries()) {
  const type = ownType(text, marks)
  const m = marks ?? DEFAULT_MARKS[type]
  if (!(m > 0 && m <= 10) || Math.round(m * 2) !== m * 2) return { ok: false, error: { code: 'marks_range', marks: m } }
  const q: Question = {
    id: `own-${seed.toString(36)}${k ? `-${k}` : ''}`, chapter: p.meta.chapters[0], type, level: 'medium',
    text: { en: text, hi: text },
    answer: { en: 'Your own question: write the answer you expect here.', hi: 'आपका अपना सवाल: अपेक्षित उत्तर यहाँ लिखें।' },
    verified: false, source: 'teacher',
  }
  ALL.set(q.id, q)
  if (BOOK.slug === p.meta.subject && BOOK.classLevel === p.meta.classLevel) BANK.push(q) // into the bank, so later papers can use it too
  items.push({ uid: uid(), qid: q.id, marks: m })
  }
  const np = bump(p, [...p.items, ...items])
  return { ok: true, paper: np, diff: { kind: 'add', after: items.map(i => findN(np, i.uid)!), totalBefore: total(p), totalAfter: total(np), touchedUid: items[items.length - 1].uid } }
}

/**
 * The teacher changed a question's wording on the paper itself (typed, dictated with Wispr Flow, or
 * rewritten with Flow's Command Mode). The question gets a new copy with the new words; the bank's
 * original stays as it was, and undo brings the old wording back.
 */
export function rewordQ(p: Paper, uidOf: string, lang: 'en' | 'hi', text: string): EditResult {
  const cur = findN(p, uidOf)
  if (!cur) return { ok: false, error: { code: 'no_such_question', n: 0, count: p.items.length } }
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length < 3 || clean === cur.q.text[lang]) return { ok: false, error: { code: 'no_such_question', n: cur.n, count: p.items.length } }
  const base = cur.q.id.replace(/~w\d+$/, '')
  const id = `${base}~w${p.version + 1}`
  // A question written in one language only keeps both fields the same, so it shows once.
  const same = cur.q.text.en === cur.q.text.hi
  ALL.set(id, { ...cur.q, id, text: same ? { en: clean, hi: clean } : { ...cur.q.text, [lang]: clean } })
  const np = bump(p, p.items.map(i => (i.uid === uidOf ? { ...i, qid: id } : i)))
  return { ok: true, paper: np, diff: { kind: 'replace', before: [cur], after: [findN(np, uidOf)!], totalBefore: total(p), totalAfter: total(np), touchedUid: uidOf } }
}

// ───────────── Set A and Set B ─────────────

/**
 * Set B of a paper: the same questions and marks, so both sets are equally hard, but in another
 * order inside each section, with MCQ options and match columns shuffled. Children sitting
 * next to each other then cannot copy answers. Questions keep their sections, so totals match.
 */
export function setB(p: Paper): Paper {
  let h = p.version
  for (const i of p.items) for (const ch of i.qid) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const r = rng(h)
  const items: Item[] = []
  for (const type of TYPE_ORDER) {
    const group = p.items.filter(i => getQ(i.qid).type === type)
    const shuffled = [...group]
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]] }
    // make sure the order really changed
    if (shuffled.length > 1 && shuffled.every((x, i) => x === group[i])) shuffled.push(shuffled.shift()!)
    for (const it of shuffled) items.push({ ...it, qid: variantB(getQ(it.qid), r) })
  }
  return { ...p, items, meta: { ...p.meta, set: 'B' } }
}

/** The Set B copy of a question: MCQ options in another order (answer moves too), match columns re-shuffled. */
function variantB(q: Question, r: () => number): string {
  if (!q.options && !q.pairs) return q.id
  const id = `${q.id}~B`
  if (ALL.has(id)) return id
  if (q.options && q.answerIndex !== undefined) {
    const idx = q.options.map((_, i) => i)
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]] }
    let answerIndex = idx.indexOf(q.answerIndex)
    if (answerIndex === q.answerIndex) { idx.push(idx.shift()!); answerIndex = idx.indexOf(q.answerIndex) }
    ALL.set(id, { ...q, id, options: idx.map(i => q.options![i]), answerIndex, answer: q.options[q.answerIndex] })
  } else {
    ALL.set(id, { ...q, id }) // a new id gives the match columns another shuffle
  }
  return id
}
