// The conversation. Takes what the teacher said, returns the new state and one short reply.
// Replies are built from what actually changed, never free-written.

import { CHAPTERS, TYPE_LABEL, type Bilingual, type QType } from '../data/bank'
import { guessLang } from './normalize'
import { initialMarks, marksRespond, ROSTER, studentName, type MarksState } from './marks'
import { parse, type Intent, type Ref, type SpecPartial } from './parse'
import {
  addQ, available, buildPaper, countTotal, numbered, removeQ, replaceQ, setLang, setMarks, suggestPattern, sumCounts, swapQ, total,
  type Counts, type Diff, type EditError, type EditResult, type Paper, type PaperLang, type Spec,
} from './paper'

export type ReplyLang = 'en' | 'hi'
export type Awaiting = 'chapters' | 'pattern' | 'lang' | 'confirmPattern' | 'confirmMismatch' | null

export interface Turn {
  id: number
  who: 'teacher' | 'assistant'
  text: string
  lang: ReplyLang
  tone?: 'normal' | 'ask' | 'warn' | 'done'
}

export interface Pending {
  paper: Paper
  diff: Diff
  summary: Bilingual
}

export interface State {
  spec: SpecPartial
  awaiting: Awaiting
  suggested?: Counts
  paper?: Paper
  history: Paper[]
  pending?: Pending
  lastDiff?: { diff: Diff; summary: Bilingual }
  lastTouchedUid?: string
  replyLang: ReplyLang
  replyPref: 'auto' | ReplyLang
  confirmEdits: boolean
  turns: Turn[]
  seed: number
  mode: 'paper' | 'marks'
  marks: MarksState
}

export const initialState = (): State => ({
  spec: {},
  awaiting: null,
  history: [],
  replyLang: 'en',
  replyPref: 'auto',
  confirmEdits: true,
  turns: [],
  seed: 7,
  mode: 'paper',
  marks: initialMarks(),
})

const b = (en: string, hi: string): Bilingual => ({ en, hi })
let turnId = 0

const EN_TYPE: Record<QType, [string, string]> = { mcq: ['MCQ', 'MCQs'], short: ['short answer', 'short answers'], numerical: ['numerical', 'numericals'], long: ['long answer', 'long answers'] }
const typeName = (t: QType, n: number, l: ReplyLang) => (l === 'hi' ? `${n} ${TYPE_LABEL[t].hi}` : `${n} ${EN_TYPE[t][n === 1 ? 0 : 1]}`)
const patternText = (c: Counts, l: ReplyLang) =>
  (['mcq', 'short', 'numerical', 'long'] as QType[]).filter(t => c[t] > 0).map(t => typeName(t, c[t], l)).join(l === 'hi' ? ', ' : ', ')
const chapterList = (chs: number[], l: ReplyLang) => (l === 'hi' ? `अध्याय ${chs.join(', ')}` : `chapter${chs.length > 1 ? 's' : ''} ${chs.join(', ')}`)
const marksWord = (n: number, l: ReplyLang) => (l === 'hi' ? `${n} अंक` : `${n} mark${n === 1 ? '' : 's'}`)

function say(st: State, msg: Bilingual, tone: Turn['tone'] = 'normal'): State {
  return { ...st, turns: [...st.turns, { id: ++turnId, who: 'assistant', text: msg[st.replyLang], lang: st.replyLang, tone }] }
}

// ───────────── Setup: collect what the paper needs ─────────────

function mergeSpec(a: SpecPartial, x: SpecPartial): SpecPartial {
  return { ...a, ...x, counts: x.counts ? { ...(a.counts ?? {}), ...x.counts } : a.counts }
}

const PACK_CHAPTERS = CHAPTERS.map(c => c.n)

function nextQuestion(st: State): State {
  const sp = st.spec
  const notes: Bilingual[] = []
  if (sp.classLevel && sp.classLevel !== 8) notes.push(b('This demo has Class 8 only, so I am using Class 8.', 'इस डेमो में केवल कक्षा 8 है, इसलिए कक्षा 8 ले रहा हूँ।'))
  if (sp.subject && sp.subject !== 'science') notes.push(b('This demo has Science only.', 'इस डेमो में केवल विज्ञान है।'))
  const prefix = (m: Bilingual): Bilingual => (notes.length ? b(notes.map(n => n.en).join(' ') + ' ' + m.en, notes.map(n => n.hi).join(' ') + ' ' + m.hi) : m)

  // chapters
  let chapters = sp.allChapters ? PACK_CHAPTERS : (sp.chapters ?? [])
  const outside = chapters.filter(c => !PACK_CHAPTERS.includes(c))
  chapters = chapters.filter(c => PACK_CHAPTERS.includes(c))
  if (!chapters.length) {
    const extra = outside.length
      ? b(`Chapter ${outside.join(', ')} is not in this demo pack. `, `अध्याय ${outside.join(', ')} इस डेमो में नहीं है। `)
      : b('', '')
    return say({ ...st, awaiting: 'chapters' }, prefix(b(`${extra.en}Which chapters? This pack has 4, 5 and 6.`, `${extra.hi}कौन-से अध्याय? इसमें 4, 5 और 6 हैं।`)), 'ask')
  }
  if (outside.length) notes.push(b(`Chapter ${outside.join(', ')} is not in this pack; skipping it.`, `अध्याय ${outside.join(', ')} इसमें नहीं है, उसे छोड़ रहा हूँ।`))
  st = { ...st, spec: { ...sp, chapters, allChapters: false } }

  // pattern
  const c = sp.counts
  const hasPattern = c && Object.values(c).some(v => (v ?? 0) > 0)
  if (!hasPattern) {
    if (sp.totalMarks) {
      const sug = suggestPattern(sp.totalMarks, chapters.some(ch => ch === 5 || ch === 6))
      if (sug) {
        return say({ ...st, awaiting: 'confirmPattern', suggested: sug }, prefix(b(
          `For ${sp.totalMarks} marks I suggest ${patternText(sug, 'en')}. Say yes, or tell me your own pattern.`,
          `${sp.totalMarks} अंकों के लिए सुझाव: ${patternText(sug, 'hi')}। "हाँ" बोलें या अपना पैटर्न बताएँ।`)), 'ask')
      }
    }
    return say({ ...st, awaiting: 'pattern' }, prefix(b(
      'How many of each? For example: 5 MCQ, 3 short, 1 numerical, 1 long.',
      'हर प्रकार के कितने प्रश्न? जैसे: 5 MCQ, 3 लघु, 1 संख्यात्मक, 1 दीर्घ।')), 'ask')
  }
  const counts: Counts = { mcq: c!.mcq ?? 0, short: c!.short ?? 0, numerical: c!.numerical ?? 0, long: c!.long ?? 0 }

  // marks mismatch
  const sum = sumCounts(counts)
  if (sp.totalMarks && sum !== sp.totalMarks && st.awaiting !== 'confirmMismatch') {
    return say({ ...st, awaiting: 'confirmMismatch' }, prefix(b(
      `That pattern adds up to ${sum} marks, not ${sp.totalMarks}. Say yes to keep ${sum}, or change the pattern.`,
      `यह पैटर्न ${sum} अंक का बनता है, ${sp.totalMarks} का नहीं। ${sum} रखने के लिए "हाँ" बोलें, या पैटर्न बदलें।`)), 'warn')
  }

  // availability
  const av = available(chapters)
  const short = (['mcq', 'short', 'numerical', 'long'] as QType[]).filter(t => counts[t] > av[t])
  if (short.length) {
    const t = short[0]
    return say({ ...st, awaiting: 'pattern' }, prefix(b(
      `The bank has only ${typeName(t, av[t], 'en')} for ${chapterList(chapters, 'en')}. Please lower that number.`,
      `${chapterList(chapters, 'hi')} में केवल ${av[t]} ${TYPE_LABEL[t].hi} प्रश्न हैं। कृपया संख्या कम करें।`)), 'warn')
  }

  // language
  if (!sp.lang) {
    return say({ ...st, awaiting: 'lang', spec: { ...st.spec, counts } }, prefix(b(
      'Paper in English, Hindi, or both?',
      'पेपर अंग्रेज़ी में, हिंदी में, या दोनों में?')), 'ask')
  }

  // build
  const spec: Spec = { classLevel: 8, chapters, counts, lang: sp.lang, durationMin: sp.durationMin, level: sp.level, totalMarks: sp.totalMarks }
  const { paper, shortfalls } = buildPaper(spec, st.seed)
  const tot = total(paper)
  const msg = b(
    `Done. ${countTotal(counts)} questions, ${tot} marks, from ${chapterList(chapters, 'en')}. Tell me what to change.`,
    `पेपर तैयार। ${countTotal(counts)} प्रश्न, ${tot} अंक, ${chapterList(chapters, 'hi')} से। जो बदलना हो, बताइए।`)
  let next: State = { ...st, paper, history: [], awaiting: null, suggested: undefined, lastDiff: undefined, pending: undefined }
  if (shortfalls.length) next = say(next, b('Some types had fewer questions than asked.', 'कुछ प्रकार में माँगे से कम प्रश्न मिले।'), 'warn')
  return say(next, prefix(msg), 'done')
}

function handleSetup(st: State, it: Intent): State {
  if (it.kind === 'restart') return say({ ...st, spec: {}, awaiting: null }, b('Starting fresh. Which class, subject and chapters?', 'नए सिरे से शुरू। कौन-सी कक्षा, विषय और अध्याय?'), 'ask')
  if (it.kind === 'help') return say(st, HELP_SETUP, 'normal')
  if (it.kind === 'confirm') {
    if (st.awaiting === 'confirmPattern' && st.suggested) return nextQuestion({ ...st, spec: { ...st.spec, counts: st.suggested }, awaiting: null })
    if (st.awaiting === 'confirmMismatch') return nextQuestion({ ...st, spec: { ...st.spec, totalMarks: undefined }, awaiting: null })
    if (st.awaiting === 'lang') return nextQuestion({ ...st, spec: { ...st.spec, lang: 'en' } })
    return nextQuestion(st)
  }
  if (it.kind === 'lang') return nextQuestion({ ...st, spec: { ...st.spec, lang: it.lang } })
  if (it.kind === 'spec') {
    let spec = mergeSpec(st.spec, it.spec)
    // A bare number list while we wait for chapters: "4 aur 5"
    return nextQuestion({ ...st, spec, awaiting: st.awaiting === 'confirmMismatch' && it.spec.counts ? null : st.awaiting })
  }
  if (it.kind === 'reject' && st.awaiting === 'confirmPattern') return say({ ...st, awaiting: 'pattern', suggested: undefined }, b('Okay. Tell me how many of each type.', 'ठीक है। हर प्रकार के कितने प्रश्न, बताइए।'), 'ask')
  return say(st, b(
    "I didn't get that. Try: Class 8 Science, chapters 5 and 6, 20 marks.",
    'समझ नहीं आया। ऐसे बोलें: कक्षा 8 विज्ञान, अध्याय 5 और 6, 20 अंक।'), 'warn')
}

function bareChapters(raw: string, st: State): number[] | null {
  if (st.awaiting !== 'chapters') return null
  const nums = raw.match(/\d+/g)?.map(Number) ?? []
  return nums.length && nums.every(n => n < 20) ? nums : null
}

// ───────────── Editing ─────────────

function resolveRef(p: Paper, ref: Ref, lastUid?: string): number | { error: Bilingual } {
  const list = numbered(p)
  if (ref.n !== undefined) return ref.n
  if (ref.last) return list.length
  if (ref.pronoun) {
    const hit = list.find(x => x.item.uid === lastUid)
    if (hit) return hit.n
    return { error: b('Which question? Say its number, like "Q3".', 'कौन-सा प्रश्न? नंबर बोलें, जैसे "Q3"।') }
  }
  if (ref.section && ref.sectionIndex) {
    const hit = list.find(x => x.section === ref.section && x.sectionIndex === ref.sectionIndex)
    if (hit) return hit.n
    const inSec = list.filter(x => x.section === ref.section).length
    return { error: b(`Section ${ref.section} has ${inSec} questions. Which one?`, `सेक्शन ${ref.section} में ${inSec} प्रश्न हैं। कौन-सा?`) }
  }
  return { error: b('Which question? Say its number.', 'कौन-सा प्रश्न? नंबर बोलें।') }
}

function errorMsg(e: EditError): Bilingual {
  switch (e.code) {
    case 'no_such_question': return b(`There is no Q${e.n}. The paper has ${e.count} questions.`, `Q${e.n} नहीं है। पेपर में ${e.count} प्रश्न हैं।`)
    case 'none_left': return e.chapter
      ? b(`No unused ${TYPE_LABEL[e.type].en.toLowerCase()} question left in chapter ${e.chapter}.`, `अध्याय ${e.chapter} में कोई और ${TYPE_LABEL[e.type].hi} प्रश्न नहीं बचा।`)
      : b(`No unused ${TYPE_LABEL[e.type].en.toLowerCase()} question left in these chapters.`, `इन अध्यायों में कोई और ${TYPE_LABEL[e.type].hi} प्रश्न नहीं बचा।`)
    case 'no_level': return b(`I have no ${e.dir} question of that kind for Q${e.n}.`, `Q${e.n} के लिए इससे ${e.dir === 'easier' ? 'आसान' : 'कठिन'} प्रश्न नहीं है।`)
    case 'marks_range': return b(`${e.marks} marks is not allowed. Use 0.5 to 10.`, `${e.marks} अंक नहीं दिए जा सकते। 0.5 से 10 तक रखें।`)
    case 'chapter_not_in_pack': return b(`Chapter ${e.chapter} is not in this pack. It has 4, 5 and 6.`, `अध्याय ${e.chapter} इसमें नहीं है। इसमें 4, 5 और 6 हैं।`)
  }
}

function summarize(d: Diff, p: Paper): Bilingual {
  const tot = (l: ReplyLang) => (d.totalAfter !== d.totalBefore
    ? (l === 'hi' ? ` कुल ${d.totalBefore} से ${d.totalAfter} अंक।` : ` Total ${d.totalBefore} → ${d.totalAfter} marks.`)
    : (l === 'hi' ? ` कुल अब भी ${d.totalAfter}।` : ` Total still ${d.totalAfter}.`))
  switch (d.kind) {
    case 'replace': {
      const a = d.after![0], x = d.before![0]
      const moved = a.n !== x.n
      return b(
        `Q${x.n} → chapter ${a.q.chapter} ${TYPE_LABEL[a.q.type].en.toLowerCase()}, ${marksWord(a.item.marks, 'en')}${moved ? `, now Q${a.n} in Section ${a.section}` : ''}.${tot('en')}`,
        `Q${x.n} बदला: अध्याय ${a.q.chapter} का ${TYPE_LABEL[a.q.type].hi}, ${marksWord(a.item.marks, 'hi')}${moved ? `, अब सेक्शन ${a.section} में Q${a.n}` : ''}।${tot('hi')}`)
    }
    case 'remove': {
      const x = d.before![0]
      return b(`Q${x.n} removed. ${numbered(p).length} questions now.${tot('en')}`, `Q${x.n} हटाया। अब ${numbered(p).length} प्रश्न।${tot('hi')}`)
    }
    case 'add': {
      const a = d.after!
      const ns = a.map(x => `Q${x.n}`).join(', ')
      return b(`Added ${ns}, ${TYPE_LABEL[a[0].q.type].en.toLowerCase()} from chapter ${[...new Set(a.map(x => x.q.chapter))].join(', ')}.${tot('en')}`,
        `${ns} जोड़ा, अध्याय ${[...new Set(a.map(x => x.q.chapter))].join(', ')} से ${TYPE_LABEL[a[0].q.type].hi}।${tot('hi')}`)
    }
    case 'setMarks': {
      const x = d.before![0], a = d.after![0]
      return b(`Q${x.n}: ${x.item.marks} → ${marksWord(a.item.marks, 'en')}.${tot('en')}`, `Q${x.n}: ${x.item.marks} से ${marksWord(a.item.marks, 'hi')}।${tot('hi')}`)
    }
    case 'swap': {
      const [x, y] = d.before!
      return b(`Swapped Q${x.n} and Q${y.n}.`, `Q${x.n} और Q${y.n} की जगह बदली।`)
    }
    case 'lang': {
      const l = p.meta.lang
      const name = { en: ['English', 'अंग्रेज़ी'], hi: ['Hindi', 'हिंदी'], bi: ['Hindi and English', 'हिंदी और अंग्रेज़ी'] }[l]
      return b(`Paper is now in ${name[0]}.`, `पेपर अब ${name[1]} में है।`)
    }
  }
}

function stageOrApply(st: State, r: EditResult): State {
  if (!r.ok) return say(st, errorMsg(r.error), 'warn')
  const summary = summarize(r.diff, r.paper)
  if (st.confirmEdits && r.diff.kind !== 'lang') {
    const ask = b(' Keep it?', ' रखूँ?')
    return say({ ...st, pending: { paper: r.paper, diff: r.diff, summary } }, b(summary.en + ask.en, summary.hi + ask.hi), 'ask')
  }
  return say(commit(st, r.paper, r.diff, summary), summary, 'done')
}

function commit(st: State, paper: Paper, diff: Diff, summary: Bilingual): State {
  return {
    ...st,
    history: st.paper ? [...st.history, st.paper] : st.history,
    paper,
    pending: undefined,
    lastDiff: { diff, summary },
    lastTouchedUid: diff.touchedUid ?? st.lastTouchedUid,
    seed: st.seed + 1,
  }
}

function handleEdit(st: State, it: Intent, raw: string): State {
  const p = st.paper!
  if (st.pending) {
    if (it.kind === 'confirm') {
      const { paper, diff, summary } = st.pending
      return say(commit(st, paper, diff, summary), b('Saved.', 'सेव किया।'), 'done')
    }
    if (it.kind === 'reject' || it.kind === 'undo') return say({ ...st, pending: undefined }, b('Okay, left it as it was.', 'ठीक है, पहले जैसा रहने दिया।'), 'normal')
    st = { ...st, pending: undefined } // a new command replaces the pending one
  }
  const seed = st.seed * 31 + p.version
  const withRef = (ref: Ref, f: (n: number) => EditResult): State => {
    const n = resolveRef(p, ref, st.lastTouchedUid)
    if (typeof n !== 'number') return say(st, n.error, 'ask')
    return stageOrApply(st, f(n))
  }
  switch (it.kind) {
    case 'replace': return withRef(it.ref, n => replaceQ(p, n, { type: it.type, chapter: it.chapter, levelShift: it.levelShift }, seed))
    case 'remove': return withRef(it.ref, n => removeQ(p, n))
    case 'setMarks': return withRef(it.ref, n => setMarks(p, n, it.marks))
    case 'add': return stageOrApply(st, addQ(p, it.type, it.count, { chapter: it.chapter }, seed))
    case 'swap': {
      const a = resolveRef(p, it.a, st.lastTouchedUid), c = resolveRef(p, it.b, st.lastTouchedUid)
      if (typeof a !== 'number') return say(st, a.error, 'ask')
      if (typeof c !== 'number') return say(st, c.error, 'ask')
      return stageOrApply(st, swapQ(p, a, c))
    }
    case 'lang': return stageOrApply(st, setLang(p, it.lang))
    case 'undo': {
      if (!st.history.length) return say(st, b('Nothing to undo.', 'वापस करने को कुछ नहीं है।'), 'normal')
      const prev = st.history[st.history.length - 1]
      return say({ ...st, paper: prev, history: st.history.slice(0, -1), lastDiff: undefined }, b(`Undone. Back to version ${prev.version}. Total ${total(prev)} marks.`, `वापस किया। संस्करण ${prev.version}, कुल ${total(prev)} अंक।`), 'done')
    }
    case 'whatChanged':
      return say(st, st.lastDiff ? st.lastDiff.summary : b('No changes yet.', 'अभी कोई बदलाव नहीं।'), 'normal')
    case 'total': {
      const list = numbered(p)
      return say(st, b(`${list.length} questions, ${total(p)} marks.`, `${list.length} प्रश्न, कुल ${total(p)} अंक।`), 'normal')
    }
    case 'read': {
      const n = resolveRef(p, it.ref, st.lastTouchedUid)
      if (typeof n !== 'number') return say(st, n.error, 'ask')
      const x = numbered(p).find(q => q.n === n)
      if (!x) return say(st, errorMsg({ code: 'no_such_question', n, count: numbered(p).length }), 'warn')
      const l = st.replyLang
      const text = (p.meta.lang === 'hi' || (p.meta.lang === 'bi' && l === 'hi')) ? x.q.text.hi : x.q.text.en
      return say({ ...st, lastTouchedUid: x.item.uid }, b(`Q${n}, ${marksWord(x.item.marks, 'en')}: ${text}`, `Q${n}, ${marksWord(x.item.marks, 'hi')}: ${text}`), 'normal')
    }
    case 'restart': return say({ ...initialState(), replyLang: st.replyLang, replyPref: st.replyPref, confirmEdits: st.confirmEdits, turns: st.turns }, b('New paper. Which chapters?', 'नया पेपर। कौन-से अध्याय?'), 'ask')
    case 'help': return say(st, HELP_EDIT, 'normal')
    case 'toMarks': return enterMarks(st)
    case 'confirm': return say(st, b('Nothing is waiting. Tell me a change, like "replace Q3".', 'कुछ बाकी नहीं है। कोई बदलाव बताइए, जैसे "Q3 बदलो"।'), 'normal')
    case 'reject': return say(st, b('Okay.', 'ठीक है।'), 'normal')
    case 'spec': {
      // A spec while editing: language or duration changes apply directly; anything else means a new paper.
      if (it.spec.durationMin && Object.keys(it.spec).length === 1) {
        const np = { ...p, version: p.version + 1, meta: { ...p.meta, durationMin: it.spec.durationMin } }
        return say(commit(st, np, { kind: 'lang', totalBefore: total(p), totalAfter: total(np) }, b('Time changed.', 'समय बदला।')), b(`Time set to ${it.spec.durationMin} minutes.`, `समय ${it.spec.durationMin} मिनट किया।`), 'done')
      }
      return say(st, b('To make a different paper, say "new paper". To change this one, name a question, like "Q3".', 'दूसरा पेपर बनाने के लिए "नया पेपर" बोलें। इसी में बदलाव के लिए प्रश्न का नंबर बोलें, जैसे "Q3"।'), 'ask')
    }
    default:
      return say(st, b('I didn\'t get that. Try "replace Q3 with a numerical from chapter 6".', 'समझ नहीं आया। ऐसे बोलें: "Q3 को अध्याय 6 का संख्यात्मक बना दो"।'), 'warn')
  }
}

const HELP_SETUP = b(
  'Say the class, chapters and pattern, like: "Class 8 Science, chapters 5 and 6, 5 MCQ, 3 short, 1 numerical, 1 long, in Hindi".',
  'कक्षा, अध्याय और पैटर्न बोलें, जैसे: "कक्षा 8 विज्ञान, अध्याय 5 और 6, 5 MCQ, 3 लघु, 1 संख्यात्मक, 1 दीर्घ, हिंदी में"।')
const HELP_EDIT = b(
  'You can say: replace Q3 with a numerical from chapter 6, make Q2 easier, remove Q5, add one more MCQ, make Q4 3 marks, swap Q1 and Q2, read Q3, undo, what changed. When copies are checked, say "marks entry".',
  'आप बोल सकते हैं: Q3 को अध्याय 6 का संख्यात्मक बना दो, Q2 आसान करो, Q5 हटाओ, एक और MCQ जोड़ो, Q4 के अंक 3 कर दो, Q1 और Q2 की जगह बदलो, Q3 पढ़ो, वापस करो, क्या बदला। कॉपियाँ जाँचने के बाद "marks entry" बोलें।')

export function respond(prev: State, raw: string): State {
  const text = raw.trim()
  if (!text) return prev
  // Keep the teacher's language unless this line clearly says otherwise ("haan", "undo" or a list of marks says nothing).
  const g = guessLang(text)
  const replyLang: ReplyLang = prev.replyPref !== 'auto' ? prev.replyPref
    : g ?? (prev.turns.some(t => t.who === 'teacher') ? prev.replyLang : 'en')
  let st: State = { ...prev, replyLang, turns: [...prev.turns, { id: ++turnId, who: 'teacher', text, lang: replyLang }] }
  if (!st.paper) {
    const chs = bareChapters(text, st)
    if (chs) return handleSetup(st, { kind: 'spec', spec: { chapters: chs } })
    const it = parse(text, { hasPaper: false })
    // While waiting for language, a single word like "both" or "Hindi" is a language answer.
    return handleSetup(st, it)
  }
  if (st.mode === 'marks') {
    const r = marksRespond(st.marks, st.paper, text)
    st = { ...st, marks: r.ms }
    if (r.leave) st = { ...st, mode: 'paper' }
    return say(st, r.msg, r.tone)
  }
  return handleEdit(st, parse(text, { hasPaper: true }), text)
}

export function enterMarks(st: State): State {
  if (!st.paper) return say(st, b('Make the paper first.', 'पहले पेपर बनाइए।'), 'warn')
  const st2: State = { ...st, mode: 'marks', pending: undefined }
  const r = st2.marks.current
  const savedCount = Object.values(st2.marks.copies).filter(c => c.saved).length
  return say(st2, b(
    `Marks entry for class 8-B, ${ROSTER.length} students. ${savedCount ? `${savedCount} saved. ` : ''}Roll ${r}, ${studentName(r)}: say the marks, like "Q1 do, Q2 saadhe teen".`,
    `कक्षा 8-B के अंक, ${ROSTER.length} विद्यार्थी। ${savedCount ? `${savedCount} सेव। ` : ''}रोल ${r}, ${studentName(r)}: अंक बोलें, जैसे "Q1 दो, Q2 साढ़े तीन"।`), 'normal')
}

export function leaveMarks(st: State): State {
  return say({ ...st, mode: 'paper' }, b('Back to the paper.', 'पेपर पर वापस।'), 'normal')
}

export const greeting = (st: State): State =>
  say(st, b('Namaste. Tell me what test you need, for example: "Class 8 Science, chapters 5 and 6, 20 marks".',
    'नमस्ते। बताइए कैसा टेस्ट चाहिए, जैसे: "कक्षा 8 विज्ञान, अध्याय 5 और 6, 20 अंक"।'), 'normal')

export type { PaperLang }
