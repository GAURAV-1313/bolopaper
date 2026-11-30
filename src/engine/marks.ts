// Marks entry by voice. The teacher holds a checked copy and speaks the marks:
//   "Roll 12. Q1 do, Q2 saadhe teen, Q3 zero"   or just   "do, saadhe teen, zero, chaar"
// Code checks every mark against that question's maximum, adds up the total, and reads it back.
// A copy is saved only after the teacher says yes, and every save goes into an append-only log.

import type { Bilingual } from '../data/bank'
import { normalize, parseNumberAt, tokens } from './normalize'
import { numbered, type Numbered, type Paper } from './paper'

export interface Student {
  roll: number
  name: string
}

/** A sample class, used until the teacher gives their own list. */
export const SAMPLE_NAMES = [
  'Aarav Sharma', 'Priya Verma', 'Mohammed Imran', 'Ananya Iyer', 'Rohit Yadav', 'Sneha Patil',
  'Karan Singh', 'Fatima Khan', 'Vikram Reddy', 'Pooja Gupta', 'Arjun Das', 'Meera Nair',
]
export const ROSTER: Student[] = SAMPLE_NAMES.map((name, i) => ({ roll: i + 1, name }))
export const CLASS = { section: 'B' }

/** Use the teacher's own class list. Roll numbers follow the order given. */
export function setRoster(names: string[], section?: string) {
  const clean = names.map(n => n.trim()).filter(Boolean).slice(0, 120)
  if (clean.length) ROSTER.splice(0, ROSTER.length, ...clean.map((name, i) => ({ roll: i + 1, name })))
  if (section !== undefined) CLASS.section = section.trim().toUpperCase().slice(0, 4) || 'A'
}

/** Names from a pasted or dictated list: one per line, or separated by commas, with or without roll numbers. */
export function parseNames(text: string): string[] {
  return text
    .split(/\n|,|;|(?:\s+(?=\d{1,3}[.)]\s))/)
    .map(l => l.replace(/^\s*(roll\s*(no\.?|number)?\s*)?\d{1,3}\s*[.):-]?\s*/i, '').replace(/[.]+$/, '').trim())
    .filter(l => l.length > 1 && /\p{L}/u.test(l))
    .map(l => l.replace(/\s+/g, ' '))
}

export interface Mark {
  v: number
  na?: boolean // not attempted
}

export interface CopyEntry {
  values: Record<string, Mark> // by question uid
  words: string[] // what the teacher said for this copy, kept for the record
  writtenTotal?: number
  saved?: { at: string; total: number; hash: string }
}

export interface LogEntry {
  seq: number
  roll: number
  total: number
  max: number
  marks: { n: number; v: number; na?: boolean }[]
  words: string[]
  at: string
  prevHash: string
  hash: string
}

export type MarksAwaiting =
  | { kind: 'value'; uid: string; n: number; max: number; alt?: number; heard: number }
  | { kind: 'save' }
  | null

export interface MarksState {
  current: number
  copies: Record<number, CopyEntry>
  awaiting: MarksAwaiting
  undo: { roll: number; entry: CopyEntry }[]
  log: LogEntry[]
  savedWithoutYes: 0 // stays 0: there is no code path that saves without a yes
  /** The teacher's own class list and section, when given. */
  roster?: string[]
  section?: string
  /** A short note per student, for the parent message. */
  remarks?: Record<number, string>
}

export const initialMarks = (): MarksState => ({ current: 1, copies: {}, awaiting: null, undo: [], log: [], savedWithoutYes: 0 })

const b = (en: string, hi: string): Bilingual => ({ en, hi })
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

export const entryOf = (ms: MarksState, roll: number): CopyEntry => ms.copies[roll] ?? { values: {}, words: [] }
export const copyTotal = (e: CopyEntry) => Object.values(e.values).reduce((s, m) => s + m.v, 0)
export const classLabel = (classLevel: number) => `${classLevel}-${CLASS.section}`
export const studentName = (roll: number) => ROSTER.find(s => s.roll === roll)?.name ?? `Roll ${roll}`

// Heard numbers that are often a mishearing of a smaller one: teen/terah/tees, do/barah, char/chaudah/chalis ...
const SOUND_ALIKE: Record<number, number> = { 13: 3, 30: 3, 12: 2, 14: 4, 40: 4, 15: 5, 50: 5, 16: 6, 60: 6, 17: 7, 70: 7, 18: 8, 80: 8, 10: 1, 20: 2 }

// Short FNV-1a hash, enough to show that the log was not edited after the fact.
export function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}

export function verifyLog(log: LogEntry[]): number | null {
  let prev = '00000000'
  for (const e of log) {
    const { hash: h, ...rest } = e
    if (e.prevHash !== prev || hash(JSON.stringify(rest)) !== h) return e.seq
    prev = h
  }
  return null
}

// ───────────── Parsing what the teacher said ─────────────

const FILLER = new Set(['ke', 'ka', 'ki', 'ko', 'mein', 'me', 'main', 'par', 'pe', 'marks', 'mark', 'ank', 'number', 'nambar', 'diye', 'diya', 'de', 'dena', 'hai', 'hain', 'and', 'aur', 'is', 'gets', 'got', 'ne', 'liye', 'mile', 'mila', 'out', 'of'])
const NA_WORDS = new Set(['chhoda', 'chhod', 'chora', 'skip', 'skipped', 'blank', 'khali', 'attempt', 'na', 'absent'])
const FULL_WORDS = new Set(['full', 'poore', 'pure', 'pura', 'poora', 'puri', 'poori', 'max'])
const VERB_BEFORE_DO = new Set(['kar', 'karo', 'de', 'bata', 'batao', 'hata', 'badal', 'likh', 'save', 'chhod', 'bhej', 'dikha', 'sunao', 'suna'])
const CORRECTION = new Set(['nahi', 'no', 'sorry', 'matlab', 'actually', 'galti', 'galat', 'sahi'])

export type MarkToken =
  | { kind: 'roll'; roll: number }
  | { kind: 'set'; n?: number; v: number | 'full'; na?: boolean; correction?: boolean }

export interface MarksIntent {
  items: MarkToken[]
  cmd?: 'save' | 'reject' | 'undo' | 'total' | 'next' | 'prev' | 'report' | 'toPaper' | 'help' | 'reopen'
  writtenTotal?: number
}

export function parseMarks(raw: string): MarksIntent {
  const s = normalize(raw)
  const t = tokens(s)
  const out: MarksIntent = { items: [] }
  const has = (...w: string[]) => w.some(x => t.includes(x))
  const seq = (...p: string[]) => p.some(x => new RegExp(`(^| )${x}( |$)`).test(s))

  if (seq('back to paper', 'paper pe wapas', 'paper par wapas', 'paper dikhao', 'edit paper', 'paper mode')) { out.cmd = 'toPaper'; return out }
  if (seq('class report', 'class ka haal', 'principal', 'summary', 'saransh', 'result batao', 'result kaisa', 'weak questions', 'weakest', 'sabse kamzor', 'kamzor sawaal', 'kaun sa sawaal', 'report do', 'report dikhao')) { out.cmd = 'report'; return out }
  if (seq('help', 'madad', 'kya bolu', 'kya bol sakti', 'what can i say')) { out.cmd = 'help'; return out }
  if (seq('undo', 'wapas karo', 'wapas', 'pichla hatao', 'galti hui')) { out.cmd = 'undo'; return out }

  // "copy pe 42 likha hai" / "written total 42" / "total 42 likha"
  const li = t.findIndex(w => ['likha', 'likhe', 'written', 'wrote'].includes(w))
  if (li >= 0) {
    for (let k = Math.max(0, li - 4); k < Math.min(t.length, li + 4); k++) {
      const n = parseNumberAt(t, k)
      if (n && k !== li) { out.writtenTotal = n.value; break }
    }
  }

  let i = 0
  let lastSetIdx = -1
  while (i < t.length) {
    const w = t[i]
    if ((w === 'roll' || w === 'role' || w === 'rol') ) {
      let k = i + 1
      if (t[k] === 'number' || t[k] === 'no' || t[k] === 'nambar') k++
      const n = parseNumberAt(t, k)
      if (n && Number.isInteger(n.value)) { out.items.push({ kind: 'roll', roll: n.value }); i = k + n.len; continue }
    }
    if (w === 'q' || w === 'question' || w === 'sawaal' || w === 'sawal' || w === 'prashn') {
      const qn = parseNumberAt(t, i + 1, false)
      if (qn && Number.isInteger(qn.value)) {
        let k = i + 1 + qn.len
        while (k < t.length && FILLER.has(t[k])) k++
        const val = readValue(t, k)
        if (val) {
          out.items.push({ kind: 'set', n: qn.value, ...val.mark })
          lastSetIdx = out.items.length - 1
          i = k + val.len
          continue
        }
        i = k
        continue
      }
    }
    // "teen nahi chaar": a correction for the value just given
    if (CORRECTION.has(w) && lastSetIdx >= 0) {
      let k = i + 1
      while (k < t.length && FILLER.has(t[k])) k++
      const val = readValue(t, k)
      if (val) {
        const prev = out.items[lastSetIdx] as Extract<MarkToken, { kind: 'set' }>
        out.items[lastSetIdx] = { ...prev, ...val.mark, correction: true }
        i = k + val.len
        continue
      }
    }
    // Words near "likha" belong to the written total, not to a question.
    if (li >= 0 && out.writtenTotal !== undefined && Math.abs(i - li) <= 4) { i++; continue }
    // "kar do", "save kar do": here "do" is a verb, not the number 2.
    if (w === 'do' && VERB_BEFORE_DO.has(t[i - 1] ?? '')) { i++; continue }
    // A bare value fills the next empty question.
    const val = readValue(t, i)
    if (val) {
      out.items.push({ kind: 'set', ...val.mark })
      lastSetIdx = out.items.length - 1
      i += val.len
      continue
    }
    i++
  }

  if (!out.items.length && out.writtenTotal === undefined) {
    if (has('haan', 'han', 'yes', 'ok', 'okay', 'theek', 'thik', 'sahi', 'save', 'done', 'confirm', 'bilkul') || seq('ho gaya', 'ho gayi')) out.cmd = 'save'
    else if (has('nahi', 'no', 'cancel', 'galat')) out.cmd = 'reject'
    else if (has('total', 'kitne', 'kitna', 'kul')) out.cmd = 'total'
    else if (has('next', 'agla', 'agli', 'aage')) out.cmd = 'next'
    else if (has('previous', 'pichla', 'pichli', 'peeche')) out.cmd = 'prev'
    else if (has('dobara', 'again', 'reopen', 'edit', 'phir')) out.cmd = 'reopen'
  } else if (has('next', 'agla', 'agli') && !out.items.some(x => x.kind === 'set')) out.cmd = 'next'
  return out
}

function readValue(t: string[], k: number): { mark: { v: number | 'full'; na?: boolean }; len: number } | null {
  const w = t[k]
  if (w === undefined) return null
  if (w === 'zero' || w === 'shunya' || w === 'sifar' || w === 'nil' || w === 'nothing' || w === 'kuch') return { mark: { v: 0 }, len: w === 'kuch' && t[k + 1] === 'nahi' ? 2 : 1 }
  if (NA_WORDS.has(w)) return { mark: { v: 0, na: true }, len: t[k + 1] === 'nahi' || t[k + 1] === 'kiya' ? 2 : 1 }
  if (FULL_WORDS.has(w)) return { mark: { v: 'full' }, len: t[k + 1] === 'marks' || t[k + 1] === 'ank' ? 2 : 1 }
  const n = parseNumberAt(t, k)
  if (n) return { mark: { v: n.value }, len: n.len }
  return null
}

// ───────────── Applying it ─────────────

export interface MarksReply {
  ms: MarksState
  msg: Bilingual
  tone: 'normal' | 'ask' | 'warn' | 'done'
  leave?: boolean
}

const qList = (p: Paper) => numbered(p)

function missing(p: Paper, e: CopyEntry): Numbered[] {
  return qList(p).filter(x => e.values[x.item.uid] === undefined)
}

function rangeText(xs: Numbered[], l: 'en' | 'hi') {
  if (!xs.length) return ''
  const ns = xs.map(x => x.n)
  const parts: string[] = []
  let a = ns[0], prev = ns[0]
  for (const n of [...ns.slice(1), Infinity]) {
    if (n === prev + 1) { prev = n; continue }
    parts.push(a === prev ? `Q${a}` : `Q${a}–Q${prev}`)
    a = prev = n
  }
  return parts.join(', ')
}

function readBack(p: Paper, roll: number, e: CopyEntry): Bilingual {
  const tot = copyTotal(e)
  const max = qList(p).reduce((s, x) => s + x.item.marks, 0)
  const first = studentName(roll).split(' ')[0]
  return b(`That makes ${fmt(tot)} out of ${max} for ${first}, roll ${roll}. Save?`, `${first} (रोल ${roll}) के ${max} में से ${fmt(tot)} बनते हैं। सेव करूँ?`)
}

function nextUnsaved(ms: MarksState, from: number): number | null {
  for (let k = 1; k <= ROSTER.length; k++) {
    const r = ((from - 1 + k) % ROSTER.length) + 1
    if (!ms.copies[r]?.saved) return r
  }
  return null
}

export function marksRespond(ms0: MarksState, paper: Paper, raw: string): MarksReply {
  const it = parseMarks(raw)
  let ms: MarksState = { ...ms0 }
  const list = qList(paper)
  const maxTotal = list.reduce((s, x) => s + x.item.marks, 0)

  if (it.cmd === 'toPaper') return { ms, msg: b('Okay, back to the paper.', 'ठीक है, वापस पेपर पर।'), tone: 'normal', leave: true }
  if (it.cmd === 'help') return { ms, msg: b("Just read me the marks as you check, like “Q1 do, Q2 saadhe teen”, or say them in order: “ek, zero, do”. Say “save” when a copy is done, “undo” if I got something wrong, and “class report” to see which questions the class found hard.", 'जैसे-जैसे कॉपी देखें, मार्क्स बोलते जाइए, जैसे “Q1 दो, Q2 साढ़े तीन”, या क्रम से: “एक, ज़ीरो, दो”। कॉपी पूरी हो तो “सेव” बोलिए, गलती हो तो “वापस”, और “क्लास रिपोर्ट” से पता चलेगा कि बच्चों को कौन-से सवाल मुश्किल लगे।'), tone: 'normal' }
  if (it.cmd === 'report') return { ms, ...classReport(ms, paper) }

  // Answering "Q2: 3 or 13?"
  const aw = ms.awaiting
  if (aw && aw.kind === 'value') {
    const firstSet = it.items.find(x => x.kind === 'set') as Extract<MarkToken, { kind: 'set' }> | undefined
    if (it.cmd === 'save' && aw.alt !== undefined) it.items.push({ kind: 'set', n: aw.n, v: aw.alt })
    else if (firstSet && firstSet.n === undefined) firstSet.n = aw.n
  }

  // Undo the last change on this copy.
  if (it.cmd === 'undo') {
    const last = ms.undo[ms.undo.length - 1]
    if (!last) return { ms, msg: b("There's nothing to undo yet.", 'अभी वापस करने को कुछ नहीं है।'), tone: 'normal' }
    return {
      ms: { ...ms, copies: { ...ms.copies, [last.roll]: last.entry }, undo: ms.undo.slice(0, -1), current: last.roll, awaiting: null },
      msg: b(`Undone. Roll ${last.roll} is back to ${fmt(copyTotal(last.entry))}.`, `वापस कर दिया। रोल ${last.roll} फिर से ${fmt(copyTotal(last.entry))} पर है।`), tone: 'done',
    }
  }

  // Roll changes
  for (const x of it.items) if (x.kind === 'roll') {
    if (!ROSTER.some(s => s.roll === x.roll)) return { ms, msg: b(`There's no roll ${x.roll} in this class; it goes from 1 to ${ROSTER.length}. Which roll did you mean?`, `इस क्लास में रोल ${x.roll} नहीं है, रोल 1 से ${ROSTER.length} तक हैं। कौन-सा रोल?`), tone: 'warn' }
    ms = { ...ms, current: x.roll, awaiting: null }
  }
  if (it.cmd === 'next') {
    const r = nextUnsaved(ms, ms.current)
    if (r === null) return { ms, msg: b("That's every copy saved. Say “class report” to see how the class did.", 'सारी कॉपियाँ सेव हो गईं। “क्लास रिपोर्ट” बोलिए, देखते हैं क्लास ने कैसा किया।'), tone: 'done' }
    return { ms: { ...ms, current: r, awaiting: null }, msg: b(`Okay, roll ${r}, ${studentName(r)}. Go ahead with the marks.`, `ठीक है, रोल ${r}, ${studentName(r)}। मार्क्स बोलिए।`), tone: 'normal' }
  }
  if (it.cmd === 'prev') {
    const r = Math.max(1, ms.current - 1)
    return { ms: { ...ms, current: r, awaiting: null }, msg: b(`Okay, roll ${r}, ${studentName(r)}. Go ahead with the marks.`, `ठीक है, रोल ${r}, ${studentName(r)}। मार्क्स बोलिए।`), tone: 'normal' }
  }

  const roll = ms.current
  let e: CopyEntry = entryOf(ms, roll)

  if (it.cmd === 'reopen' && e.saved) {
    ms = { ...ms, copies: { ...ms.copies, [roll]: { ...e, saved: undefined } }, awaiting: null }
    return { ms, msg: b(`Roll ${roll} is open again. Which marks should I change?`, `रोल ${roll} फिर से खुल गया। कौन-से मार्क्स बदलने हैं?`), tone: 'normal' }
  }

  const sets = it.items.filter((x): x is Extract<MarkToken, { kind: 'set' }> => x.kind === 'set')
  if (sets.length && e.saved) {
    return { ms, msg: b(`Roll ${roll} is already saved at ${fmt(e.saved.total)}. Do you want to change it? Say “roll ${roll} edit”, or “next” to move on.`, `रोल ${roll} पहले ही ${fmt(e.saved.total)} पर सेव है। बदलना है तो “रोल ${roll} एडिट” बोलिए, नहीं तो “अगला”।`), tone: 'warn' }
  }

  // Apply marks one by one; stop at the first one that needs a question back.
  const before: CopyEntry = e
  const changed: { n: number; v: number; na?: boolean }[] = []
  let problem: MarksReply | null = null
  for (const s of sets) {
    let target: Numbered | undefined
    if (s.n !== undefined) {
      target = list.find(x => x.n === s.n)
      if (!target) { problem = { ms, msg: b(`There's no Q${s.n}, the paper has ${list.length} questions. Which one did you mean?`, `Q${s.n} तो है ही नहीं, पेपर में ${list.length} सवाल हैं। कौन-सा वाला?`), tone: 'warn' }; break }
    } else {
      target = list.find(x => e.values[x.item.uid] === undefined)
      if (!target) { problem = { ms, msg: b('Every question already has a mark. Which one should I change? Say it like “Q3 do”.', 'सारे सवालों के मार्क्स आ चुके हैं। कौन-सा बदलना है? ऐसे बोलिए: “Q3 दो”।'), tone: 'warn' }; break }
    }
    const max = target.item.marks
    const v = s.v === 'full' ? max : s.v
    if (Math.round(v * 2) !== v * 2) { problem = { ms, msg: b(`For Q${target.n}, ${v} won't work. Whole or half marks only. What should it be?`, `Q${target.n} के लिए ${v} नहीं चलेगा, पूरे या आधे मार्क्स ही। कितने दूँ?`), tone: 'warn' }; break }
    if (v > max) {
      const alt = SOUND_ALIKE[v]
      const ask: MarksAwaiting = { kind: 'value', uid: target.item.uid, n: target.n, max, heard: v, alt: alt !== undefined && alt <= max ? alt : undefined }
      problem = {
        ms: { ...ms, awaiting: ask },
        msg: ask.alt !== undefined
          ? b(`Q${target.n}: did you say ${ask.alt} or ${v}? Its maximum is ${fmt(max)}.`, `Q${target.n} में ${ask.alt} बोला या ${v}? इसमें ज़्यादा से ज़्यादा ${fmt(max)} ही मिल सकते हैं।`)
          : b(`Q${target.n} is only out of ${fmt(max)}, but I heard ${fmt(v)}. How many should it get?`, `Q${target.n} में ज़्यादा से ज़्यादा ${fmt(max)} ही मिल सकते हैं, मैंने ${fmt(v)} सुना। कितने दूँ?`),
        tone: 'ask',
      }
      break
    }
    e = { ...e, values: { ...e.values, [target.item.uid]: { v, na: s.na } } }
    changed.push({ n: target.n, v, na: s.na })
  }

  if (changed.length || it.writtenTotal !== undefined) {
    e = { ...e, words: [...e.words, raw], writtenTotal: it.writtenTotal ?? e.writtenTotal }
    ms = { ...ms, copies: { ...ms.copies, [roll]: e }, undo: [...ms.undo, { roll, entry: before }].slice(-50), awaiting: problem?.ms.awaiting ?? null }
  }
  if (problem) return { ...problem, ms: { ...ms, awaiting: problem.ms.awaiting } }

  // Total written on the copy vs. what the questions add up to.
  const tot = copyTotal(e)
  const left = missing(paper, e)
  if (it.writtenTotal !== undefined && !left.length && it.writtenTotal !== tot) {
    return { ms: { ...ms, awaiting: null }, msg: b(`Hold on: the copy says ${fmt(it.writtenTotal)}, but the questions add up to ${fmt(tot)}. Could you check the marks once?`, `एक मिनट: कॉपी पर ${fmt(it.writtenTotal)} लिखा है, पर सवालों का जोड़ ${fmt(tot)} बनता है। एक बार मार्क्स देख लेंगे?`), tone: 'warn' }
  }

  if (it.writtenTotal !== undefined && !changed.length) {
    if (!left.length) {
      return { ms: { ...ms, awaiting: { kind: 'save' } }, msg: b(`Matches: the copy says ${fmt(it.writtenTotal)} and the questions add up to ${fmt(tot)} too. Save?`, `सही है, कॉपी पर भी ${fmt(it.writtenTotal)} है और जोड़ भी ${fmt(tot)}। सेव करूँ?`), tone: 'ask' }
    }
    return { ms, msg: b(`Noted, the copy says ${fmt(it.writtenTotal)}. ${rangeText(left, 'en')} still to go.`, `नोट कर लिया, कॉपी पर ${fmt(it.writtenTotal)} लिखा है। ${rangeText(left, 'hi')} अभी बाकी हैं।`), tone: 'normal' }
  }

  if (it.cmd === 'total') {
    return { ms, msg: b(`Roll ${roll} has ${fmt(tot)} so far${left.length ? `, with ${rangeText(left, 'en')} still to go` : ''}.`, `रोल ${roll} के अब तक ${fmt(tot)} मार्क्स${left.length ? `, ${rangeText(left, 'hi')} अभी बाकी हैं` : ''}।`), tone: 'normal' }
  }

  // Save
  if (it.cmd === 'save' && !changed.length) {
    if (left.length) return { ms, msg: b(`${rangeText(left, 'en')} still need marks. What did they get?`, `${rangeText(left, 'hi')} के मार्क्स अभी बाकी हैं। कितने आए?`), tone: 'warn' }
    if (e.saved) return { ms, msg: b(`Roll ${roll} is already saved.`, `रोल ${roll} पहले ही सेव हो चुका है।`), tone: 'normal' }
    const prevHash = ms.log.length ? ms.log[ms.log.length - 1].hash : '00000000'
    const at = new Date().toISOString()
    const body: Omit<LogEntry, 'hash'> = {
      seq: ms.log.length + 1, roll, total: tot, max: maxTotal,
      marks: list.map(x => ({ n: x.n, v: e.values[x.item.uid].v, na: e.values[x.item.uid].na })),
      words: [...e.words, raw], at, prevHash,
    }
    const entry: LogEntry = { ...body, hash: hash(JSON.stringify(body)) }
    const saved: CopyEntry = { ...e, saved: { at, total: tot, hash: entry.hash } }
    ms = { ...ms, copies: { ...ms.copies, [roll]: saved }, log: [...ms.log, entry], awaiting: null }
    const nxt = nextUnsaved(ms, roll)
    if (nxt !== null) ms = { ...ms, current: nxt }
    return {
      ms,
      msg: nxt !== null
        ? b(`Saved roll ${roll}: ${fmt(tot)}. Next up, roll ${nxt}, ${studentName(nxt)}.`, `रोल ${roll} सेव, ${fmt(tot)} मार्क्स। अब रोल ${nxt}, ${studentName(nxt)} की कॉपी।`)
        : b(`Saved roll ${roll}: ${fmt(tot)}. That was the last copy! Say “class report” to see how everyone did.`, `रोल ${roll} सेव, ${fmt(tot)} मार्क्स। यह आख़िरी कॉपी थी! “क्लास रिपोर्ट” बोलिए, देखते हैं सबने कैसा किया।`),
      tone: 'done',
    }
  }
  if (it.cmd === 'reject' && ms0.awaiting?.kind === 'save') {
    return { ms: { ...ms, awaiting: null }, msg: b('Okay, not saved yet. Which mark should I change?', 'ठीक है, अभी सेव नहीं किया। कौन-सा मार्क बदलना है?'), tone: 'normal' }
  }

  if (!changed.length) {
    if (it.items.some(x => x.kind === 'roll')) {
      const done = list.length - left.length
      return { ms, msg: b(`Okay, roll ${roll}, ${studentName(roll)}.${done ? ` ${done} of ${list.length} questions are marked already.` : ' Go ahead with the marks.'}`, `ठीक है, रोल ${roll}, ${studentName(roll)}।${done ? ` ${list.length} में से ${done} सवालों के मार्क्स आ चुके हैं।` : ' मार्क्स बोलिए।'}`), tone: 'normal' }
    }
    return { ms, msg: b("Sorry, I didn't catch the marks. Try it like “Q1 do, Q2 saadhe teen”.", 'माफ़ कीजिए, मार्क्स समझ नहीं आए। ऐसे बोलिए: “Q1 दो, Q2 साढ़े तीन”।'), tone: 'warn' }
  }

  // Confirm what was heard, then read back when the copy is complete.
  const heard = changed.map(c => `Q${c.n} ${c.na ? (c.v === 0 ? 'NA' : fmt(c.v)) : fmt(c.v)}`).join(', ')
  if (!left.length) {
    ms = { ...ms, awaiting: { kind: 'save' } }
    const rb = readBack(paper, roll, e)
    return { ms, msg: b(`${heard}. ${rb.en}`, `${heard}। ${rb.hi}`), tone: 'ask' }
  }
  return { ms, msg: b(`Got it: ${heard}. ${rangeText(left, 'en')} left.`, `ठीक है: ${heard}। ${rangeText(left, 'hi')} बाकी।`), tone: 'normal' }
}

// ───────────── Grades and the class summary ─────────────

/** CBSE-style nine-point grades by percentage (A1 91–100 … E2 20 and below). 33% is the pass mark. */
export const GRADES: { g: string; min: number }[] = [
  { g: 'A1', min: 91 }, { g: 'A2', min: 81 }, { g: 'B1', min: 71 }, { g: 'B2', min: 61 }, { g: 'C1', min: 51 },
  { g: 'C2', min: 41 }, { g: 'D', min: 33 }, { g: 'E1', min: 21 }, { g: 'E2', min: 0 },
]
export const PASS_PCT = 33
export function gradeOf(got: number, max: number): string {
  const pct = max > 0 ? Math.round((got / max) * 100) : 0
  return GRADES.find(x => pct >= x.min)!.g
}

export interface ClassSummary {
  saved: number
  of: number
  max: number
  avg: number
  high: { roll: number; name: string; total: number }
  low: { roll: number; name: string; total: number }
  passed: number
  grades: { g: string; count: number }[]
  weak: { n: number; chapter: number; pct: number }[]
  needHelp: { roll: number; name: string; total: number }[]
}

/** Everything a head teacher asks for after a test, from saved copies only. */
export function classSummary(ms: MarksState, paper: Paper): ClassSummary | null {
  const rows = ROSTER.map(s => ({ roll: s.roll, name: s.name, total: ms.copies[s.roll]?.saved?.total })).filter((r): r is { roll: number; name: string; total: number } => r.total !== undefined)
  if (!rows.length) return null
  const max = qList(paper).reduce((s, x) => s + x.item.marks, 0)
  const sorted = [...rows].sort((a, b) => b.total - a.total)
  const counts = new Map<string, number>()
  for (const r of rows) { const g = gradeOf(r.total, max); counts.set(g, (counts.get(g) ?? 0) + 1) }
  const passMark = (max * PASS_PCT) / 100
  return {
    saved: rows.length, of: ROSTER.length, max,
    avg: rows.reduce((s, r) => s + r.total, 0) / rows.length,
    high: sorted[0], low: sorted[sorted.length - 1],
    passed: rows.filter(r => r.total >= passMark).length,
    grades: GRADES.filter(x => counts.has(x.g)).map(x => ({ g: x.g, count: counts.get(x.g)! })),
    weak: questionStats(ms, paper).filter(s => s.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, 2).map(s => ({ n: s.n, chapter: s.chapter, pct: s.pct })),
    needHelp: rows.filter(r => r.total < passMark).sort((a, b) => a.total - b.total),
  }
}

export function classReport(ms: MarksState, paper: Paper): { msg: Bilingual; tone: 'normal' | 'warn' } {
  const saved = Object.values(ms.copies).filter(c => c.saved)
  if (!saved.length) return { msg: b("No copies are saved yet, so there's nothing to report. Let's start with roll 1.", 'अभी कोई कॉपी सेव नहीं हुई, तो रिपोर्ट नहीं बन सकती। रोल 1 से शुरू करते हैं।'), tone: 'warn' }
  const stats = questionStats(ms, paper)
  // A question everyone got fully right is never "weakest", even when it ties.
  const weak = stats.filter(s => s.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, 2)
  const avg = saved.reduce((s, c) => s + c.saved!.total, 0) / saved.length
  const max = qList(paper).reduce((s, x) => s + x.item.marks, 0)
  const copies = (n: number) => (n === 1 ? '1 copy' : `${n} copies`)
  const sum = classSummary(ms, paper)!
  const top = sum.grades.filter(g => g.g.startsWith('A')).reduce((s, g) => s + g.count, 0)
  const pass = b(` ${sum.passed} of ${sum.saved} passed${top ? `, and ${top} got an A grade` : ''}.`, ` ${sum.saved} में से ${sum.passed} पास${top ? `, ${top} को A ग्रेड` : ''}।`)
  return {
    msg: b(
      `${copies(saved.length)} saved, class average ${avg.toFixed(1)} out of ${max}.${pass.en} ${weak.length ? `The class found ${weak.map(w => `Q${w.n} (${Math.round(w.pct)}%, chapter ${w.chapter})`).join(' and ')} hardest, so those may need another go in class.` : 'Everyone got full marks on every question. Great work!'}`,
      `${saved.length} कॉपियाँ सेव, क्लास का औसत ${max} में से ${avg.toFixed(1)}।${pass.hi} ${weak.length ? `सबसे ज़्यादा दिक्कत ${weak.map(w => `Q${w.n} (${Math.round(w.pct)}%, चैप्टर ${w.chapter})`).join(' और ')} में हुई, इन्हें क्लास में एक बार और करवा सकते हैं।` : 'हर सवाल में सबको पूरे मार्क्स मिले। बहुत बढ़िया!'}`),
    tone: 'normal',
  }
}

export function questionStats(ms: MarksState, paper: Paper) {
  const saved = Object.values(ms.copies).filter(c => c.saved)
  return qList(paper).map(x => {
    const vals = saved.map(c => c.values[x.item.uid]?.v).filter((v): v is number => v !== undefined)
    const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0
    return { n: x.n, uid: x.item.uid, chapter: x.q.chapter, max: x.item.marks, avg, pct: vals.length ? (avg / x.item.marks) * 100 : 0, count: vals.length }
  })
}

export function toCSV(ms: MarksState, paper: Paper): string {
  const list = qList(paper)
  const max = list.reduce((s, x) => s + x.item.marks, 0)
  const head = ['Roll', 'Name', ...list.map(x => `Q${x.n} (${x.item.marks})`), `Total (${max})`, 'Status']
  const rows = ROSTER.map(s => {
    const e = ms.copies[s.roll]
    const cells = list.map(x => { const m = e?.values[x.item.uid]; return m === undefined ? '' : m.na ? 'NA' : fmt(m.v) })
    return [String(s.roll), s.name, ...cells, e ? fmt(copyTotal(e)) : '', e?.saved ? 'Saved' : e ? 'Draft' : '']
  })
  return [head, ...rows].map(r => r.map(c => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')
}
