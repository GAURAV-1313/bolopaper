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

export const CLASS_NAME = '8-B'
export const ROSTER: Student[] = [
  'Aarav Sharma', 'Priya Verma', 'Mohammed Imran', 'Ananya Iyer', 'Rohit Yadav', 'Sneha Patil',
  'Karan Singh', 'Fatima Khan', 'Vikram Reddy', 'Pooja Gupta', 'Arjun Das', 'Meera Nair',
].map((name, i) => ({ roll: i + 1, name }))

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
}

export const initialMarks = (): MarksState => ({ current: 1, copies: {}, awaiting: null, undo: [], log: [], savedWithoutYes: 0 })

const b = (en: string, hi: string): Bilingual => ({ en, hi })
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

export const entryOf = (ms: MarksState, roll: number): CopyEntry => ms.copies[roll] ?? { values: {}, words: [] }
export const copyTotal = (e: CopyEntry) => Object.values(e.values).reduce((s, m) => s + m.v, 0)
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
  if (seq('class report', 'class ka haal', 'weak questions', 'weakest', 'sabse kamzor', 'kamzor sawaal', 'kaun sa sawaal', 'report do', 'report dikhao')) { out.cmd = 'report'; return out }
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
  return b(`Roll ${roll}, ${studentName(roll)}: ${fmt(tot)} out of ${max}. Save?`, `रोल ${roll}, ${studentName(roll)}: ${max} में से ${fmt(tot)}। सेव करूँ?`)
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

  if (it.cmd === 'toPaper') return { ms, msg: b('Back to the paper.', 'पेपर पर वापस।'), tone: 'normal', leave: true }
  if (it.cmd === 'help') return { ms, msg: b('Say the roll, then marks: "Roll 3, Q1 do, Q2 saadhe teen". Or just the marks in order. Say "save" when done, "undo" to fix, "class report" for weak questions.', 'रोल और फिर अंक बोलें: "रोल 3, Q1 दो, Q2 साढ़े तीन"। या बस क्रम से अंक। पूरा होने पर "सेव", गलती पर "वापस", कमज़ोर प्रश्नों के लिए "क्लास रिपोर्ट"।'), tone: 'normal' }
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
    if (!last) return { ms, msg: b('Nothing to undo.', 'वापस करने को कुछ नहीं।'), tone: 'normal' }
    return {
      ms: { ...ms, copies: { ...ms.copies, [last.roll]: last.entry }, undo: ms.undo.slice(0, -1), current: last.roll, awaiting: null },
      msg: b(`Undone. Roll ${last.roll} back to ${fmt(copyTotal(last.entry))}.`, `वापस किया। रोल ${last.roll} फिर ${fmt(copyTotal(last.entry))} पर।`), tone: 'done',
    }
  }

  // Roll changes
  for (const x of it.items) if (x.kind === 'roll') {
    if (!ROSTER.some(s => s.roll === x.roll)) return { ms, msg: b(`There is no roll ${x.roll}. This class has rolls 1 to ${ROSTER.length}.`, `रोल ${x.roll} नहीं है। इस कक्षा में रोल 1 से ${ROSTER.length} हैं।`), tone: 'warn' }
    ms = { ...ms, current: x.roll, awaiting: null }
  }
  if (it.cmd === 'next') {
    const r = nextUnsaved(ms, ms.current)
    if (r === null) return { ms, msg: b('All copies are saved.', 'सभी कॉपियाँ सेव हो गईं।'), tone: 'done' }
    return { ms: { ...ms, current: r, awaiting: null }, msg: b(`Roll ${r}, ${studentName(r)}.`, `रोल ${r}, ${studentName(r)}।`), tone: 'normal' }
  }
  if (it.cmd === 'prev') {
    const r = Math.max(1, ms.current - 1)
    return { ms: { ...ms, current: r, awaiting: null }, msg: b(`Roll ${r}, ${studentName(r)}.`, `रोल ${r}, ${studentName(r)}।`), tone: 'normal' }
  }

  const roll = ms.current
  let e: CopyEntry = entryOf(ms, roll)

  if (it.cmd === 'reopen' && e.saved) {
    ms = { ...ms, copies: { ...ms.copies, [roll]: { ...e, saved: undefined } }, awaiting: null }
    return { ms, msg: b(`Roll ${roll} is open again. Say the marks to change.`, `रोल ${roll} फिर से खुला। जो अंक बदलने हैं, बोलें।`), tone: 'normal' }
  }

  const sets = it.items.filter((x): x is Extract<MarkToken, { kind: 'set' }> => x.kind === 'set')
  if (sets.length && e.saved) {
    return { ms, msg: b(`Roll ${roll} is already saved with ${fmt(e.saved.total)}. Say "roll ${roll} edit" to change it, or "next".`, `रोल ${roll} पहले ही ${fmt(e.saved.total)} पर सेव है। बदलने के लिए "रोल ${roll} एडिट" बोलें, या "अगला"।`), tone: 'warn' }
  }

  // Apply marks one by one; stop at the first one that needs a question back.
  const before: CopyEntry = e
  const changed: { n: number; v: number; na?: boolean }[] = []
  let problem: MarksReply | null = null
  for (const s of sets) {
    let target: Numbered | undefined
    if (s.n !== undefined) {
      target = list.find(x => x.n === s.n)
      if (!target) { problem = { ms, msg: b(`There is no Q${s.n}. The paper has ${list.length} questions.`, `Q${s.n} नहीं है। पेपर में ${list.length} प्रश्न हैं।`), tone: 'warn' }; break }
    } else {
      target = list.find(x => e.values[x.item.uid] === undefined)
      if (!target) { problem = { ms, msg: b('All questions already have marks. Name the question to change, like "Q3 do".', 'सभी प्रश्नों के अंक आ चुके हैं। बदलने के लिए प्रश्न बोलें, जैसे "Q3 दो"।'), tone: 'warn' }; break }
    }
    const max = target.item.marks
    const v = s.v === 'full' ? max : s.v
    if (Math.round(v * 2) !== v * 2) { problem = { ms, msg: b(`Q${target.n}: ${v} is not a valid mark. Use whole or half marks.`, `Q${target.n}: ${v} सही अंक नहीं है। पूरे या आधे अंक दें।`), tone: 'warn' }; break }
    if (v > max) {
      const alt = SOUND_ALIKE[v]
      const ask: MarksAwaiting = { kind: 'value', uid: target.item.uid, n: target.n, max, heard: v, alt: alt !== undefined && alt <= max ? alt : undefined }
      problem = {
        ms: { ...ms, awaiting: ask },
        msg: ask.alt !== undefined
          ? b(`Q${target.n}: did you say ${ask.alt} or ${v}? Its maximum is ${fmt(max)}.`, `Q${target.n}: ${ask.alt} या ${v}? इसका अधिकतम ${fmt(max)} है।`)
          : b(`Q${target.n} is out of ${fmt(max)}, I heard ${fmt(v)}. How many?`, `Q${target.n} अधिकतम ${fmt(max)} का है, मैंने ${fmt(v)} सुना। कितने दूँ?`),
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
    return { ms: { ...ms, awaiting: null }, msg: b(`Careful: the copy says ${fmt(it.writtenTotal)}, but the questions add up to ${fmt(tot)}. Check the marks.`, `ध्यान दें: कॉपी पर ${fmt(it.writtenTotal)} लिखा है, पर प्रश्नों का जोड़ ${fmt(tot)} है। अंक जाँच लें।`), tone: 'warn' }
  }

  if (it.writtenTotal !== undefined && !changed.length) {
    if (!left.length) {
      return { ms: { ...ms, awaiting: { kind: 'save' } }, msg: b(`Matches: the copy says ${fmt(it.writtenTotal)} and the questions add up to ${fmt(tot)}. Save?`, `सही है: कॉपी पर ${fmt(it.writtenTotal)} लिखा है और प्रश्नों का जोड़ भी ${fmt(tot)} है। सेव करूँ?`), tone: 'ask' }
    }
    return { ms, msg: b(`Noted ${fmt(it.writtenTotal)} written on the copy. ${rangeText(left, 'en')} left.`, `कॉपी पर लिखा ${fmt(it.writtenTotal)} नोट किया। ${rangeText(left, 'hi')} बाकी।`), tone: 'normal' }
  }

  if (it.cmd === 'total') {
    return { ms, msg: b(`Roll ${roll}: ${fmt(tot)} so far${left.length ? `, ${rangeText(left, 'en')} left` : ''}.`, `रोल ${roll}: अब तक ${fmt(tot)}${left.length ? `, ${rangeText(left, 'hi')} बाकी` : ''}।`), tone: 'normal' }
  }

  // Save
  if (it.cmd === 'save' && !changed.length) {
    if (left.length) return { ms, msg: b(`${rangeText(left, 'en')} still need marks.`, `${rangeText(left, 'hi')} के अंक बाकी हैं।`), tone: 'warn' }
    if (e.saved) return { ms, msg: b(`Roll ${roll} is already saved.`, `रोल ${roll} पहले ही सेव है।`), tone: 'normal' }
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
        ? b(`Saved roll ${roll}: ${fmt(tot)}. Next, roll ${nxt}, ${studentName(nxt)}.`, `रोल ${roll} सेव: ${fmt(tot)}। अगला, रोल ${nxt}, ${studentName(nxt)}।`)
        : b(`Saved roll ${roll}: ${fmt(tot)}. All copies are done.`, `रोल ${roll} सेव: ${fmt(tot)}। सभी कॉपियाँ पूरी।`),
      tone: 'done',
    }
  }
  if (it.cmd === 'reject' && ms0.awaiting?.kind === 'save') {
    return { ms: { ...ms, awaiting: null }, msg: b('Okay, not saved. Say the mark to change, like "Q3 do".', 'ठीक है, सेव नहीं किया। जो बदलना है बोलें, जैसे "Q3 दो"।'), tone: 'normal' }
  }

  if (!changed.length) {
    if (it.items.some(x => x.kind === 'roll')) {
      const done = list.length - left.length
      return { ms, msg: b(`Roll ${roll}, ${studentName(roll)}.${done ? ` ${done} of ${list.length} marked.` : ''}`, `रोल ${roll}, ${studentName(roll)}।${done ? ` ${list.length} में से ${done} के अंक आ गए।` : ''}`), tone: 'normal' }
    }
    return { ms, msg: b('Say the marks, like "Q1 do, Q2 saadhe teen", or "help".', 'अंक बोलें, जैसे "Q1 दो, Q2 साढ़े तीन", या "मदद"।'), tone: 'warn' }
  }

  // Confirm what was heard, then read back when the copy is complete.
  const heard = changed.map(c => `Q${c.n} ${c.na ? (c.v === 0 ? 'NA' : fmt(c.v)) : fmt(c.v)}`).join(', ')
  if (!left.length) {
    ms = { ...ms, awaiting: { kind: 'save' } }
    const rb = readBack(paper, roll, e)
    return { ms, msg: b(`${heard}. ${rb.en}`, `${heard}। ${rb.hi}`), tone: 'ask' }
  }
  return { ms, msg: b(`${heard}. ${rangeText(left, 'en')} left.`, `${heard}। ${rangeText(left, 'hi')} बाकी।`), tone: 'normal' }
}

export function classReport(ms: MarksState, paper: Paper): { msg: Bilingual; tone: 'normal' | 'warn' } {
  const saved = Object.values(ms.copies).filter(c => c.saved)
  if (!saved.length) return { msg: b('No copies saved yet.', 'अभी कोई कॉपी सेव नहीं हुई।'), tone: 'warn' }
  const stats = questionStats(ms, paper)
  // A question everyone got fully right is never "weakest", even when it ties.
  const weak = stats.filter(s => s.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, 2)
  const avg = saved.reduce((s, c) => s + c.saved!.total, 0) / saved.length
  const max = qList(paper).reduce((s, x) => s + x.item.marks, 0)
  const copies = (n: number) => (n === 1 ? '1 copy' : `${n} copies`)
  return {
    msg: b(
      `${copies(saved.length)} saved, class average ${avg.toFixed(1)} out of ${max}. ${weak.length ? `Weakest: ${weak.map(w => `Q${w.n} (${Math.round(w.pct)}%, chapter ${w.chapter})`).join(' and ')}.` : 'Every question got full marks.'}`,
      `${saved.length} कॉपियाँ सेव, कक्षा औसत ${max} में से ${avg.toFixed(1)}। ${weak.length ? `सबसे कमज़ोर: ${weak.map(w => `Q${w.n} (${Math.round(w.pct)}%, अध्याय ${w.chapter})`).join(' और ')}।` : 'हर प्रश्न में पूरे अंक मिले।'}`),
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
