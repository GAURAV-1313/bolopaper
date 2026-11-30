// The conversation. Takes what the teacher said, returns the new state and one short reply.
// Replies are built from what actually changed, never free-written.

import { BOOK, CHAPTERS, packKey, subjectSlug, TYPE_LABEL, type Bilingual, type QType } from '../data/bank'
import { guessLang } from './normalize'
import { classLabel, initialMarks, marksRespond, ROSTER, studentName, type MarksState } from './marks'
import { parse, type Intent, type Ref, type SpecPartial } from './parse'
import {
  addOwnQs, addQ, rewordQ, available, buildPaper, TYPE_ORDER, countTotal, numbered, removeQ, replaceQ, setLang, setMarks, suggestPattern, sumCounts, swapQ, total,
  type Counts, type Diff, type EditError, type EditResult, type Paper, type PaperLang, type Spec,
} from './paper'

export type ReplyLang = 'en' | 'hi'
export type Awaiting = 'classSubject' | 'chapters' | 'pattern' | 'lang' | 'confirmPattern' | 'confirmMismatch' | null

export interface Turn {
  id: number
  who: 'teacher' | 'assistant'
  text: string
  lang: ReplyLang
  tone?: 'normal' | 'ask' | 'warn' | 'done'
  /** How the teacher's line came in: spoken to BoloPaper, dictated with Wispr Flow, or typed. */
  via?: 'voice' | 'flow' | 'typed'
}

export interface Pending {
  paper: Paper
  diff: Diff
  summary: Bilingual
}

/** Questions the bank does not have yet, to be written once by the server and stored. */
export interface Need {
  classLevel: number
  subject: string
  chapters: number[]
  topic?: string
  want: Counts
  fresh?: boolean
  level?: 'easy' | 'medium' | 'hard'
}

export interface State {
  /** True when the server can write new questions. Off by default, so the engine alone never asks for them. */
  canGenerate?: boolean
  /** Set while the app fetches questions for this request; cleared by resumeFetch. */
  fetch?: Need
  lastFetch?: string
  /** How many times this request has asked for questions (stops endless writing). */
  fetchTries?: number
  /** An edit waiting for new questions; it runs again once they arrive. */
  retry?: { intent: Intent; raw: string }
  retried?: boolean
  /** How many times in a row the current question was asked without an answer. */
  askedTimes?: number
  /** Board mode was asked for by voice; the app opens it and clears this. */
  showBoard?: boolean
  /** The teacher said "you decide": fill whatever is missing with sensible choices. */
  delegated?: boolean
  /** Choices made on the teacher's behalf, said together when the paper is ready. */
  notesCarry?: Bilingual[]
  fetchFailed?: boolean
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
/** After restoring saved work, new lines continue numbering from the saved ones. */
export function continueTurnIds(turns: Turn[]) { turnId = Math.max(turnId, ...turns.map(t => t.id)) }

const EN_TYPE: Record<QType, [string, string]> = { mcq: ['MCQ', 'MCQs'], fill: ['fill in the blank', 'fill in the blanks'], match: ['match the following', 'match the following'], short: ['short answer', 'short answers'], numerical: ['numerical', 'numericals'], long: ['long answer', 'long answers'] }
const typeName = (t: QType, n: number, l: ReplyLang) => (l === 'hi' ? `${n} ${HI_TYPE[t][n === 1 ? 0 : 1]}` : `${n} ${EN_TYPE[t][n === 1 ? 0 : 1]}`)
const andList = (xs: string[], l: ReplyLang) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${l === 'hi' ? 'और' : 'and'} ${xs[xs.length - 1]}` : xs[0] ?? '')
const patternText = (c: Counts, l: ReplyLang) =>
  andList(TYPE_ORDER.filter(t => c[t] > 0).map(t => typeName(t, c[t], l)), l)
const chapterList = (chs: number[], l: ReplyLang) => {
  const list = chs.length > 1 ? `${chs.slice(0, -1).join(', ')} ${l === 'hi' ? 'और' : 'and'} ${chs[chs.length - 1]}` : `${chs[0]}`
  return l === 'hi' ? `चैप्टर ${list}` : `chapter${chs.length > 1 ? 's' : ''} ${list}`
}
const marksWord = (n: number, l: ReplyLang) => (l === 'hi' ? `${n} मार्क${n === 1 ? '' : 'स'}` : `${n} mark${n === 1 ? '' : 's'}`)
/** A few ways to say the same short thing, so it does not sound like a recording. */
const vary = <T,>(xs: T[]): T => xs[turnId % xs.length]
const HI_TYPE: Record<QType, [string, string]> = { mcq: ['MCQ', 'MCQ'], fill: ['रिक्त स्थान', 'रिक्त स्थान'], match: ['मिलान वाला सवाल', 'मिलान वाले सवाल'], short: ['छोटा सवाल', 'छोटे सवाल'], numerical: ['न्यूमेरिकल', 'न्यूमेरिकल'], long: ['लंबा सवाल', 'लंबे सवाल'] }

function say(st: State, msg: Bilingual, tone: Turn['tone'] = 'normal'): State {
  return { ...st, turns: [...st.turns, { id: ++turnId, who: 'assistant', text: msg[st.replyLang], lang: st.replyLang, tone }] }
}

// ───────────── Setup: collect what the paper needs ─────────────

function mergeSpec(a: SpecPartial, x: SpecPartial): SpecPartial {
  return { ...a, ...x, counts: x.counts ? { ...(a.counts ?? {}), ...x.counts } : a.counts }
}

const DEFAULT_WANT: Counts = { mcq: 5, fill: 0, match: 0, short: 3, numerical: 2, long: 2 }
const packName = (cls: number, subj: string, l: ReplyLang) => {
  const name = subj.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
  return l === 'hi' ? `कक्षा ${cls} ${name}` : `Class ${cls} ${name}`
}
const packList = (l: ReplyLang) => {
  const ns = CHAPTERS.map(c => c.n)
  const last = ns[ns.length - 1]
  return ns.length > 1 ? `${ns.slice(0, -1).join(', ')} ${l === 'hi' ? 'और' : 'and'} ${last}` : `${last}`
}

/** Ask the app to write questions. Two tries per request at most, so it never loops. */
function askFetch(st: State, need: Need): State | null {
  if (!st.canGenerate || st.fetchFailed || (st.fetchTries ?? 0) >= 2) return null
  // a second try for the same thing asks for a fresh set on top of what is stored
  const again = st.lastFetch === JSON.stringify({ ...need, fresh: undefined })
  if (again) need = { ...need, fresh: true }
  const what = `${packName(need.classLevel, need.subject, 'en')}, ${chapterList(need.chapters, 'en')}`
  const whatHi = `${packName(need.classLevel, need.subject, 'hi')}, ${chapterList(need.chapters, 'hi')}`
  return say({ ...st, fetch: need, awaiting: null, fetchTries: (st.fetchTries ?? 0) + 1 }, b(`Give me a few seconds, I'm writing questions for ${what}.`, `बस कुछ सेकंड, ${whatHi} के सवाल लिख रहा हूँ।`), 'normal')
}

/** Called by the app after the fetch: carry on with the bank as it now stands. */
export function resumeFetch(st: State, ok: boolean): State {
  if (!st.fetch) return st
  const next: State = { ...st, lastFetch: JSON.stringify({ ...st.fetch, fresh: undefined }), fetch: undefined, fetchFailed: !ok }
  // an edit was waiting for these questions: run it again now
  if (next.retry && next.paper) {
    const { intent, raw } = next.retry
    return handleEdit({ ...next, retry: undefined, retried: true }, intent, raw)
  }
  if (!ok) return nextQuestion(say(next, b("I couldn't write new questions just now, so I'll use the ones I already have.", 'अभी नए सवाल नहीं लिख पाया, तो जो सवाल पहले से हैं उन्हीं से बना देता हूँ।'), 'warn'))
  return nextQuestion(next)
}

function nextQuestion(st: State): State {
  const sp = st.spec
  const notes: Bilingual[] = []
  const PACK_CHAPTERS = CHAPTERS.map(c => c.n)
  const wantClass = sp.classLevel ?? BOOK.classLevel
  const wantSubj = sp.subject ? subjectSlug(sp.subject) : BOOK.slug
  const other = packKey(wantClass, wantSubj) !== packKey(BOOK.classLevel, BOOK.slug)
  const canWrite = !!st.canGenerate && !st.fetchFailed
  const subjName = (l: ReplyLang) => packName(wantClass, wantSubj, l)
  // Asked this already and the answer did not move things on (or the teacher said "you decide"):
  // choose something sensible, say so, and carry on. Never the same question twice in a row.
  const decideFor = (what: NonNullable<Awaiting>) => !!st.delegated || st.awaiting === what
  const prefix = (m: Bilingual): Bilingual => (notes.length ? b(notes.map(n => n.en).join(' ') + ' ' + m.en, notes.map(n => n.hi).join(' ') + ' ' + m.hi) : m)
  const ask = (what: NonNullable<Awaiting>, m: Bilingual, tone: Turn['tone'] = 'ask', extra: Partial<State> = {}): State =>
    say({ ...st, ...extra, awaiting: what, askedTimes: st.awaiting === what ? (st.askedTimes ?? 0) + 1 : 0, delegated: false }, prefix(m), tone)

  // Never assume a class or subject when any can be written: ask, and the second time show how.
  if (canWrite && (!sp.classLevel || !sp.subject)) {
    if (st.awaiting === 'classSubject') {
      return ask('classSubject', b('Just the class and the subject is enough, like “class 6 science” or “class 3 English”.', 'बस क्लास और विषय बता दीजिए, जैसे “क्लास 6 साइंस” या “क्लास 3 इंग्लिश”।'))
    }
    const subj = sp.subject ? sp.subject.replace(/^./, c => c.toUpperCase()) : ''
    const q = !sp.classLevel && !sp.subject ? vary([
        b('Sure. Which class and subject is it for?', 'ज़रूर। किस क्लास और किस विषय के लिए?'),
        b('Happy to help. Which class, and which subject?', 'ज़रूर बनाते हैं। कौन-सी क्लास और कौन-सा विषय?'),
      ])
      : !sp.classLevel ? b(`${subj}, nice. Which class is it for?`, `${subj}, बढ़िया। किस क्लास के लिए?`)
      : b(`Class ${sp.classLevel}, got it. Which subject?`, `क्लास ${sp.classLevel}, ठीक है। कौन-सा विषय?`)
    return ask('classSubject', q)
  }
  const want: Counts = { fill: sp.counts?.fill ?? 0, match: sp.counts?.match ?? 0, mcq: sp.counts?.mcq ?? DEFAULT_WANT.mcq, short: sp.counts?.short ?? DEFAULT_WANT.short, numerical: sp.counts?.numerical ?? DEFAULT_WANT.numerical, long: sp.counts?.long ?? DEFAULT_WANT.long }
  if (other && !canWrite) {
    const why = st.fetchFailed ? b("I couldn't write new questions just now", 'अभी नए सवाल नहीं लिख पाया') : b("I can't write new questions right now (no key, or the budget is used up)", 'अभी नए सवाल नहीं लिख सकता (key नहीं है या बजट खत्म है)')
    notes.push(b(`${why.en}, so I'm using ${packName(BOOK.classLevel, BOOK.slug, 'en')}.`, `${why.hi}, इसलिए ${packName(BOOK.classLevel, BOOK.slug, 'hi')} ले रहा हूँ।`))
  }

  // "naye likho": write a fresh set even if this chapter has stored questions
  if (canWrite && sp.fresh && sp.chapters?.length) {
    const f = askFetch({ ...st, spec: { ...sp, fresh: false } }, { classLevel: wantClass, subject: wantSubj, chapters: sp.chapters, topic: sp.topic, want, fresh: true })
    if (f) return f
  }
  // another class or subject: have its questions written and stored, then come back here
  if (other && canWrite) {
    if (!sp.chapters?.length) {
      if (decideFor('chapters')) {
        notes.push(b(`I'll start with chapter 1. Name any other chapter to switch.`, `चैप्टर 1 से शुरू करता हूँ, कोई और चैप्टर चाहिए तो बता दीजिए।`))
        return nextQuestion({ ...st, notesCarry: [...(st.notesCarry ?? []), ...notes], spec: { ...sp, chapters: [1] }, awaiting: null, delegated: st.delegated })
      }
      return ask('chapters', vary([
        b(`${subjName('en')}, great. Which chapter should it cover? The number or the topic, either works.`, `${subjName('hi')}, बढ़िया। कौन-सा चैप्टर लें? नंबर बोलिए या टॉपिक, दोनों चलेगा।`),
        b(`Okay, ${subjName('en')}. Which chapter? You can say the topic if you don't remember the number.`, `ठीक है, ${subjName('hi')}। कौन-सा चैप्टर? नंबर याद न हो तो टॉपिक बोल दीजिए।`),
      ]))
    }
    const f = askFetch(st, { classLevel: wantClass, subject: wantSubj, chapters: sp.chapters, topic: sp.topic, want })
    if (f) return f
  }

  // chapters
  let chapters = sp.allChapters ? PACK_CHAPTERS : (sp.chapters ?? [])
  const outside = chapters.filter(c => !PACK_CHAPTERS.includes(c))
  if (outside.length) {
    const f = askFetch(st, { classLevel: wantClass, subject: wantSubj, chapters, topic: sp.topic, want })
    if (f) return f
  }
  chapters = chapters.filter(c => PACK_CHAPTERS.includes(c))
  if (!chapters.length) {
    if (decideFor('chapters') && PACK_CHAPTERS.length) {
      chapters = [PACK_CHAPTERS[0]]
      notes.push(b(`I'll take chapter ${chapters[0]} for now. Name another chapter any time.`, `अभी चैप्टर ${chapters[0]} ले रहा हूँ, कोई और चाहिए तो कभी भी बोल दीजिए।`))
    } else {
      const extra = outside.length ? b(`I don't have chapter ${outside.join(', ')} yet. `, `चैप्टर ${outside.join(', ')} अभी मेरे पास नहीं है। `) : b('', '')
      const have = canWrite
        ? b(`I have ${packList('en')} ready, and I can write any other.`, `${packList('hi')} तैयार हैं, और कोई भी चैप्टर मैं लिख सकता हूँ।`)
        : b(`I have ${packList('en')}.`, `मेरे पास ${packList('hi')} हैं।`)
      return ask('chapters', b(`${extra.en}Which chapters should I take? ${have.en}`, `${extra.hi}कौन-से चैप्टर लूँ? ${have.hi}`))
    }
  }
  if (outside.length) notes.push(b(`I couldn't get chapter ${outside.join(', ')}, so I've left it out.`, `चैप्टर ${outside.join(', ')} नहीं मिल पाया, उसे छोड़ दिया है।`))
  st = { ...st, spec: { ...sp, chapters, allChapters: false } }

  // pattern
  const c = sp.counts
  const hasPattern = c && Object.values(c).some(v => (v ?? 0) > 0)
  const withNumericals = available(chapters).numerical > 0 || ['maths', 'science', 'physics', 'chemistry'].includes(wantSubj)
  let counts: Counts
  if (!hasPattern) {
    const sug = suggestPattern(sp.totalMarks ?? 20, withNumericals)
    if (st.awaiting === 'confirmPattern' && st.suggested) {
      // they did not say yes or no: go with the suggestion
      counts = st.suggested
      notes.push(b(`I'll go with ${patternText(counts, 'en')}.`, `${patternText(counts, 'hi')} रख रहा हूँ।`))
    } else if (decideFor('pattern') && sug) {
      counts = sug
      notes.push(b(`I'll go with ${patternText(sug, 'en')}. You can change any question afterwards.`, `${patternText(sug, 'hi')} रख देता हूँ, बाद में कोई भी सवाल बदल सकते हैं।`))
    } else if (sp.totalMarks && sug) {
      return ask('confirmPattern', vary([
        b(`For ${sp.totalMarks} marks, how about ${patternText(sug, 'en')}? Say yes, or tell me what you'd like instead.`, `${sp.totalMarks} मार्क्स के लिए ${patternText(sug, 'hi')} रखें? ठीक लगे तो “हाँ” बोलिए, नहीं तो अपना बताइए।`),
        b(`${sp.totalMarks} marks. I'd suggest ${patternText(sug, 'en')}. Does that work?`, `${sp.totalMarks} मार्क्स का पेपर। मेरा सुझाव है ${patternText(sug, 'hi')}। चलेगा?`),
      ]), 'ask', { suggested: sug })
    } else {
      return ask('pattern', vary([
        b('How many questions of each kind? Something like 5 MCQs, 3 short and 1 long. Or just say “you decide”.', 'हर तरह के कितने सवाल रखें? जैसे 5 MCQ, 3 छोटे और 1 लंबा। या बस बोल दीजिए “आप ही तय कर लो”।'),
        b('What mix would you like? For example 10 MCQs and 5 short ones. If you\'d rather not choose, say “you decide”.', 'कैसा मिक्स चाहिए? जैसे 10 MCQ और 5 छोटे सवाल। तय न करना हो तो बोलिए “आप ही तय कर लो”।'),
      ]))
    }
  } else {
    counts = { mcq: c!.mcq ?? 0, fill: c!.fill ?? 0, match: c!.match ?? 0, short: c!.short ?? 0, numerical: c!.numerical ?? 0, long: c!.long ?? 0 }
  }
  st = { ...st, spec: { ...st.spec, counts } }

  // marks mismatch
  const sum = sumCounts(counts)
  if (sp.totalMarks && sum !== sp.totalMarks) {
    if (decideFor('confirmMismatch')) {
      notes.push(b(`I'll keep it at ${sum} marks.`, `${sum} मार्क्स ही रख रहा हूँ।`))
      st = { ...st, spec: { ...st.spec, totalMarks: undefined } }
    } else {
      return ask('confirmMismatch', b(
        `That adds up to ${sum} marks, not ${sp.totalMarks}. Shall I keep it at ${sum}, or would you like to change the mix?`,
        `इसका जोड़ ${sum} मार्क्स बनता है, ${sp.totalMarks} नहीं। ${sum} ही रखें, या सवाल बदलें?`), 'ask')
    }
  }

  // availability
  const av = available(chapters)
  const short = TYPE_ORDER.filter(t => counts[t] > av[t])
  if (short.length) {
    const f = askFetch(st, { classLevel: BOOK.classLevel, subject: BOOK.slug, chapters, topic: sp.topic, want: counts })
    if (f) return f
    if (canWrite) {
      // wrote twice and still short: build with what exists rather than asking the teacher to cut down
      const got = { ...counts }
      for (const t of short) got[t] = av[t]
      const lacking = andList(short.map(t => typeName(t, av[t], 'en')), 'en')
      const lackingHi = andList(short.map(t => typeName(t, av[t], 'hi')), 'hi')
      notes.push(b(`I could only get ${lacking}, so I've used those.`, `सिर्फ़ ${lackingHi} ही मिल पाए, वही रखे हैं।`))
      counts = got
      st = { ...st, spec: { ...st.spec, counts: got } }
    } else {
      const t = short[0]
      return ask('pattern', b(
        `I only have ${typeName(t, av[t], 'en')} for ${chapterList(chapters, 'en')}. Could we go with fewer?`,
        `${chapterList(chapters, 'hi')} के लिए मेरे पास सिर्फ़ ${typeName(t, av[t], 'hi')} हैं। थोड़े कम रखें?`), 'warn')
    }
  }

  // language
  let lang = st.spec.lang
  if (!lang) {
    if (decideFor('lang')) {
      lang = st.replyLang === 'hi' ? 'bi' : 'en'
      notes.push(lang === 'bi' ? b("I'll print it in both Hindi and English.", 'पेपर हिंदी और इंग्लिश दोनों में बना रहा हूँ।') : b("I'll print it in English.", 'पेपर इंग्लिश में बना रहा हूँ।'))
    } else {
      return ask('lang', vary([
        b('Should the paper be in English, Hindi, or both?', 'पेपर इंग्लिश में चाहिए, हिंदी में, या दोनों में?'),
        b('Last thing: English, Hindi, or both languages?', 'आख़िरी बात: इंग्लिश, हिंदी, या दोनों भाषाओं में?'),
      ]))
    }
  }

  // build
  const spec: Spec = { classLevel: BOOK.classLevel, chapters, counts, lang, durationMin: sp.durationMin, level: sp.level, totalMarks: sp.totalMarks }
  const { paper, shortfalls } = buildPaper(spec, st.seed)
  const tot = total(paper)
  if (shortfalls.length) notes.push(b('A couple of question types came out short, so there are a few fewer questions.', 'कुछ तरह के सवाल कम पड़ गए, इसलिए पेपर में थोड़े कम सवाल हैं।'))
  const carried = st.notesCarry ?? []
  notes.unshift(...carried)
  const msg = vary([
    b(`Your paper is ready: ${countTotal(counts)} questions, ${tot} marks, from ${chapterList(chapters, 'en')}. Have a look, and tell me anything you'd like to change.`,
      `आपका पेपर तैयार है: ${countTotal(counts)} सवाल, ${tot} मार्क्स, ${chapterList(chapters, 'hi')} से। एक बार देख लीजिए, कुछ बदलना हो तो बताइए।`),
    b(`Done! ${countTotal(counts)} questions for ${tot} marks, from ${chapterList(chapters, 'en')}. Anything you'd like me to change?`,
      `हो गया! ${chapterList(chapters, 'hi')} से ${countTotal(counts)} सवाल, कुल ${tot} मार्क्स। कुछ बदलना है?`),
  ])
  const next: State = { ...st, spec: { ...st.spec, lang }, paper, history: [], awaiting: null, askedTimes: 0, delegated: false, notesCarry: undefined, suggested: undefined, lastDiff: undefined, pending: undefined }
  return say(next, prefix(msg), 'done')
}

function handleSetup(st: State, it: Intent): State {
  if (it.kind === 'restart') return say({ ...st, spec: {}, awaiting: null, lastFetch: undefined }, b("Sure, let's start fresh. Which class and subject?", 'ठीक है, नए सिरे से शुरू करते हैं। कौन-सी क्लास और कौन-सा विषय?'), 'ask')
  if (it.kind === 'delegate') return nextQuestion({ ...st, delegated: true })
  if (it.kind === 'help') return say(st, HELP_SETUP, 'normal')
  if (it.kind === 'confirm') {
    if (st.awaiting === 'confirmPattern' && st.suggested) return nextQuestion({ ...st, spec: { ...st.spec, counts: st.suggested }, awaiting: null })
    if (st.awaiting === 'confirmMismatch') return nextQuestion({ ...st, spec: { ...st.spec, totalMarks: undefined }, awaiting: null })
    if (st.awaiting === 'lang') return nextQuestion({ ...st, delegated: true })
    return nextQuestion({ ...st, delegated: !!st.awaiting })
  }
  if (it.kind === 'lang') return nextQuestion({ ...st, spec: { ...st.spec, lang: it.lang } })
  if (it.kind === 'spec') {
    // A different class or subject is a different paper: drop chapters and pattern from the old one.
    const changes = (it.spec.classLevel && st.spec.classLevel && it.spec.classLevel !== st.spec.classLevel)
      || (it.spec.subject && st.spec.subject && subjectSlug(it.spec.subject) !== subjectSlug(st.spec.subject))
    let spec = changes ? { ...it.spec } : mergeSpec(st.spec, it.spec)
    if (changes) st = { ...st, awaiting: null, suggested: undefined, lastFetch: undefined }
    // Something new was said: whatever is still missing gets asked fresh, not counted as a repeat.
    const moved = JSON.stringify(spec) !== JSON.stringify(st.spec)
    return nextQuestion({ ...st, spec, awaiting: moved ? null : st.awaiting })
  }
  // "ek test banana hai": nothing to go on yet. Ask for the class and subject rather than "didn't get that".
  if (st.canGenerate && !st.fetchFailed && it.kind === 'unknown' && (!st.spec.classLevel || !st.spec.subject)) return nextQuestion(st)
  if (it.kind === 'reject' && st.awaiting === 'confirmPattern') return say({ ...st, awaiting: 'pattern', askedTimes: 0, suggested: undefined }, b('No problem. How many of each kind would you like?', 'कोई बात नहीं। हर तरह के कितने सवाल रखें?'), 'ask')
  if (it.kind === 'reject' && st.awaiting === 'confirmMismatch') return say({ ...st, awaiting: 'pattern', askedTimes: 0 }, b('Okay. Tell me the mix you want.', 'ठीक है। कैसा मिक्स चाहिए, बताइए।'), 'ask')
  // We asked something and the answer did not fit: carry on with a sensible choice instead of asking again.
  if (st.awaiting) return nextQuestion(st)
  return say(st, b(
    "Sorry, I didn't catch that. Tell me the class, the subject and the chapter, like “class 6 science, chapter 2”.",
    'माफ़ कीजिए, समझ नहीं पाया। क्लास, विषय और चैप्टर बता दीजिए, जैसे “क्लास 6 साइंस, चैप्टर 2”।'), 'warn')
}

function bareChapters(raw: string, st: State): number[] | null {
  if (st.awaiting !== 'chapters') return null
  // Only a bare list like "4 aur 5" or "chapter 2". "5 MCQ aur 2 short" is a pattern, not chapters.
  if (!/^[\s\d०-९,.&-]*((chapters?|ch|adhyay|अध्याय|पाठ|aur|and|or|se|to|tak|और|से|तक|ka|ke|का|के)[\s\d०-९,.&-]*)*$/i.test(raw.trim())) return null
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
    return { error: b('Which question do you mean? Just say its number, like Q3.', 'कौन-सा सवाल? बस उसका नंबर बोल दीजिए, जैसे Q3।') }
  }
  if (ref.section && ref.sectionIndex) {
    const hit = list.find(x => x.section === ref.section && x.sectionIndex === ref.sectionIndex)
    if (hit) return hit.n
    const inSec = list.filter(x => x.section === ref.section).length
    return { error: b(`Section ${ref.section} has ${inSec} questions. Which one did you mean?`, `सेक्शन ${ref.section} में ${inSec} सवाल हैं। कौन-सा वाला?`) }
  }
  return { error: b('Which question do you mean? Say its number.', 'कौन-सा सवाल? उसका नंबर बोल दीजिए।') }
}

function errorMsg(e: EditError): Bilingual {
  switch (e.code) {
    case 'no_such_question': return b(`There's no Q${e.n}, the paper has ${e.count} questions. Which one did you mean?`, `Q${e.n} तो है ही नहीं, पेपर में ${e.count} सवाल हैं। कौन-सा वाला?`)
    case 'none_left': return e.chapter
      ? b(`I've run out of ${EN_TYPE[e.type][1]} for chapter ${e.chapter}.`, `चैप्टर ${e.chapter} के ${HI_TYPE[e.type][1]} खत्म हो गए हैं।`)
      : b(`I've run out of ${EN_TYPE[e.type][1]} for these chapters.`, `इन चैप्टरों के ${HI_TYPE[e.type][1]} खत्म हो गए हैं।`)
    case 'no_level': return b(`I couldn't find an ${e.dir} one for Q${e.n}.`, `Q${e.n} के लिए इससे ${e.dir === 'easier' ? 'आसान' : 'कठिन'} सवाल नहीं मिला।`)
    case 'marks_range': return b(`${e.marks} marks won't work for one question. Anything from half a mark to 10 is fine.`, `एक सवाल के ${e.marks} मार्क्स नहीं हो सकते। आधे से 10 तक कुछ भी रख सकते हैं।`)
    case 'chapter_not_in_pack': return b(`I don't have chapter ${e.chapter} for this paper yet.`, `इस पेपर के लिए चैप्टर ${e.chapter} अभी मेरे पास नहीं है।`)
  }
}

function summarize(d: Diff, p: Paper): Bilingual {
  const tot = (l: ReplyLang) => (d.totalAfter !== d.totalBefore
    ? (l === 'hi' ? ` कुल ${d.totalBefore} से ${d.totalAfter} मार्क्स हो गए।` : ` The total goes from ${d.totalBefore} to ${d.totalAfter}.`)
    : (l === 'hi' ? ` कुल ${d.totalAfter} ही है।` : ` The total stays ${d.totalAfter}.`))
  switch (d.kind) {
    case 'replace': {
      const a = d.after![0], x = d.before![0]
      const moved = a.n !== x.n
      return b(
        `I've changed Q${x.n} to a chapter ${a.q.chapter} ${EN_TYPE[a.q.type][0]} worth ${marksWord(a.item.marks, 'en')}${moved ? `; it moves to Section ${a.section} as Q${a.n}` : ''}.${tot('en')}`,
        `Q${x.n} बदल दिया, अब यह चैप्टर ${a.q.chapter} का ${HI_TYPE[a.q.type][0]} है, ${marksWord(a.item.marks, 'hi')}${moved ? `; यह सेक्शन ${a.section} में Q${a.n} बन गया` : ''}।${tot('hi')}`)
    }
    case 'remove': {
      const x = d.before![0]
      return b(`I've taken out Q${x.n}, which leaves ${numbered(p).length} questions.${tot('en')}`, `Q${x.n} हटा दिया, अब ${numbered(p).length} सवाल बचे हैं।${tot('hi')}`)
    }
    case 'add': {
      const a = d.after!
      const ns = andList(a.map(x => `Q${x.n}`), 'en')
      const nsHi = andList(a.map(x => `Q${x.n}`), 'hi')
      const chs = [...new Set(a.map(x => x.q.chapter))]
      return b(`I've added ${ns}: ${typeName(a[0].q.type, a.length, 'en')} from ${chapterList(chs, 'en')}.${tot('en')}`,
        `${nsHi} जोड़ दिए: ${chapterList(chs, 'hi')} से ${typeName(a[0].q.type, a.length, 'hi')}।${tot('hi')}`)
    }
    case 'setMarks': {
      const x = d.before![0], a = d.after![0]
      return b(`Q${x.n} is now worth ${marksWord(a.item.marks, 'en')} instead of ${x.item.marks}.${tot('en')}`, `Q${x.n} अब ${x.item.marks} की जगह ${marksWord(a.item.marks, 'hi')} का है।${tot('hi')}`)
    }
    case 'swap': {
      const [x, y] = d.before!
      return b(`Done, Q${x.n} and Q${y.n} have swapped places.`, `हो गया, Q${x.n} और Q${y.n} की जगह बदल दी।`)
    }
    case 'lang': {
      const l = p.meta.lang
      const name = { en: ['English', 'इंग्लिश'], hi: ['Hindi', 'हिंदी'], bi: ['both Hindi and English', 'हिंदी और इंग्लिश दोनों'] }[l]
      return b(`The paper is now in ${name[0]}.`, `पेपर अब ${name[1]} में है।`)
    }
  }
}

/** An edit ran out of questions: write more for that chapter and type, then run the edit again. */
function writeForEdit(st: State, it: Intent, raw: string, e: EditError): State | null {
  if (!st.paper || st.retry || st.retried || !(e.code === 'none_left' || e.code === 'no_level' || e.code === 'chapter_not_in_pack')) return null
  const list = numbered(st.paper)
  const target = it.kind === 'replace' && it.ref.n ? list.find(x => x.n === it.ref.n) : undefined
  const type: QType = (it.kind === 'add' || it.kind === 'replace') && it.type ? it.type : e.code === 'none_left' ? e.type : target?.q.type ?? 'mcq'
  const chapter = (it.kind === 'add' || it.kind === 'replace') && it.chapter ? it.chapter : target?.q.chapter ?? st.paper.meta.chapters[0]
  const want: Counts = { mcq: 0, fill: 0, match: 0, short: 0, numerical: 0, long: 0 }
  want[type] = Math.max(2, it.kind === 'add' ? it.count + 1 : 2)
  const level = e.code === 'no_level' ? (e.dir === 'easier' ? 'easy' : 'hard') : undefined
  const f = askFetch({ ...st, fetchTries: 0 }, { classLevel: st.paper.meta.classLevel, subject: st.paper.meta.subject, chapters: [chapter], want, fresh: true, level })
  return f ? { ...f, retry: { intent: it, raw } } : null
}

function stageOrApply(st: State, r: EditResult, said?: Bilingual): State {
  if (!r.ok) return say(st, errorMsg(r.error), 'warn')
  const summary = said ?? summarize(r.diff, r.paper)
  if (st.confirmEdits && r.diff.kind !== 'lang') {
    const ask = vary([b(' Shall I keep it?', ' यह रख लूँ?'), b(' Keep this change?', ' यह बदलाव रखें?')])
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
      return say(commit(st, paper, diff, summary), vary([b("Done, it's saved. What next?", 'रख लिया। अब और क्या बदलें?'), b('Saved. Anything else?', 'सेव कर दिया। और कुछ?')]), 'done')
    }
    if (it.kind === 'reject' || it.kind === 'undo') return say({ ...st, pending: undefined }, b("Okay, I've left it as it was.", 'ठीक है, जैसा था वैसा ही रहने दिया।'), 'normal')
    st = { ...st, pending: undefined } // a new command replaces the pending one
  }
  const seed = st.seed * 31 + p.version
  const withRef = (ref: Ref, f: (n: number) => EditResult): State => {
    const n = resolveRef(p, ref, st.lastTouchedUid)
    if (typeof n !== 'number') return say(st, n.error, 'ask')
    return stageOrApply(st, f(n))
  }
  switch (it.kind) {
    case 'replace': {
      const n = resolveRef(p, it.ref, st.lastTouchedUid)
      if (typeof n !== 'number') return say(st, n.error, 'ask')
      const r = replaceQ(p, n, { type: it.type, chapter: it.chapter, levelShift: it.levelShift }, seed)
      return (!r.ok && writeForEdit(st, { ...it, ref: { n } }, raw, r.error)) || stageOrApply(st, r)
    }
    case 'remove': return withRef(it.ref, n => removeQ(p, n))
    case 'setMarks': return withRef(it.ref, n => setMarks(p, n, it.marks))
    case 'add': {
      const r = addQ(p, it.type, it.count, { chapter: it.chapter }, seed)
      return (!r.ok && writeForEdit(st, it, raw, r.error)) || stageOrApply(st, r)
    }
    case 'addOwn': {
      const r = addOwnQs(p, it.items, seed)
      if (!r.ok) return stageOrApply(st, r)
      const x = r.diff.after![0]
      const totLine = b(` The paper is now ${r.diff.totalAfter} marks.`, ` पेपर अब ${r.diff.totalAfter} मार्क्स का है।`)
      if (r.diff.after!.length > 1) {
        const ns = r.diff.after!.map(a => `Q${a.n}`)
        return stageOrApply(st, r, b(
          `I've added your ${ns.length} questions as ${andList(ns, 'en')}.${totLine.en} They have no model answers yet, so the key leaves lines for you.`,
          `आपके ${ns.length} सवाल ${andList(ns, 'hi')} बनकर जुड़ गए।${totLine.hi} इनके मॉडल उत्तर अभी नहीं हैं, उत्तर कुंजी में आपके लिए जगह छोड़ी है।`))
      }
      return stageOrApply(st, r, b(
        `I've added your question as Q${x.n}, a ${EN_TYPE[x.q.type][0]} worth ${marksWord(x.item.marks, 'en')}.${totLine.en} There's no model answer yet, so the key leaves a line for you.`,
        `आपका सवाल Q${x.n} बनकर जुड़ गया, ${HI_TYPE[x.q.type][0]}, ${marksWord(x.item.marks, 'hi')}।${totLine.hi} इसका मॉडल उत्तर अभी नहीं है, तो उत्तर कुंजी में आपके लिए जगह छोड़ी है।`))
    }
    case 'board': return say({ ...st, showBoard: true }, b(
      'Here it is on the board, one question at a time. Use the arrow keys to move, A to show the answer, and Esc to close.',
      'बोर्ड पर खोल दिया, एक-एक सवाल। आगे-पीछे के लिए तीर वाली कुंजियाँ, उत्तर के लिए A, और बंद करने के लिए Esc।'), 'done')
    case 'sets': return say(st, b(
      'Set B is ready in the Print menu: the same questions in another order, with the MCQ options shuffled, so both sets are equally hard. You can also print Set A and Set B side by side on one sheet, half A4 each.',
      'सेट B प्रिंट मेनू में तैयार है: वही सवाल, दूसरे क्रम में, MCQ के विकल्प भी बदले हुए, तो दोनों सेट बराबर कठिन हैं। सेट A और सेट B को एक ही शीट पर आधे-आधे A4 में भी छाप सकते हैं।'), 'done')
    case 'swap': {
      const a = resolveRef(p, it.a, st.lastTouchedUid), c = resolveRef(p, it.b, st.lastTouchedUid)
      if (typeof a !== 'number') return say(st, a.error, 'ask')
      if (typeof c !== 'number') return say(st, c.error, 'ask')
      return stageOrApply(st, swapQ(p, a, c))
    }
    case 'lang': return stageOrApply(st, setLang(p, it.lang))
    case 'undo': {
      if (!st.history.length) return say(st, b("There's nothing to undo yet.", 'अभी वापस करने को कुछ नहीं है।'), 'normal')
      const prev = st.history[st.history.length - 1]
      return say({ ...st, paper: prev, history: st.history.slice(0, -1), lastDiff: undefined }, b(`Undone. We're back to the earlier version, ${total(prev)} marks in total.`, `वापस कर दिया। पहले वाला पेपर, कुल ${total(prev)} मार्क्स।`), 'done')
    }
    case 'whatChanged':
      return say(st, st.lastDiff ? st.lastDiff.summary : b("Nothing's changed yet.", 'अभी तक कुछ नहीं बदला।'), 'normal')
    case 'total': {
      const list = numbered(p)
      return say(st, b(`There are ${list.length} questions, ${total(p)} marks in all.`, `कुल ${list.length} सवाल हैं, ${total(p)} मार्क्स।`), 'normal')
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
    case 'restart': return say({ ...initialState(), canGenerate: st.canGenerate, replyLang: st.replyLang, replyPref: st.replyPref, confirmEdits: st.confirmEdits, turns: st.turns }, b("Sure, a new paper. Which class and subject?", 'ठीक है, नया पेपर। कौन-सी क्लास और कौन-सा विषय?'), 'ask')
    case 'help': return say(st, HELP_EDIT, 'normal')
    case 'toMarks': return enterMarks(st)
    case 'delegate': return say(st, b("Sure. Tell me which part you'd like me to pick, or just name a question to change.", 'ठीक है। बताइए किस हिस्से का फ़ैसला मुझ पर छोड़ना है, या कोई सवाल बदलना हो तो उसका नंबर बोलिए।'), 'normal')
    case 'confirm': return say(st, b("Nothing's waiting for a yes. What would you like to change?", 'अभी हाँ के लिए कुछ नहीं है। क्या बदलना है?'), 'normal')
    case 'reject': return say(st, b('Okay.', 'ठीक है।'), 'normal')
    case 'spec': {
      // A spec while editing: language or duration changes apply directly; anything else means a new paper.
      if (it.spec.durationMin && Object.keys(it.spec).length === 1) {
        const np = { ...p, version: p.version + 1, meta: { ...p.meta, durationMin: it.spec.durationMin } }
        return say(commit(st, np, { kind: 'lang', totalBefore: total(p), totalAfter: total(np) }, b('Time changed.', 'समय बदला।')), b(`Okay, the time is now ${it.spec.durationMin} minutes.`, `ठीक है, समय अब ${it.spec.durationMin} मिनट है।`), 'done')
      }
      // Naming a class or subject while a paper is open means a new paper for it.
      if (it.spec.classLevel || it.spec.subject) {
        const fresh: State = { ...initialState(), canGenerate: st.canGenerate, replyLang: st.replyLang, replyPref: st.replyPref, confirmEdits: st.confirmEdits, turns: st.turns }
        return handleSetup(fresh, it)
      }
      return say(st, b('Do you want a new paper, or a change to this one? For this one, tell me the question, like Q3.', 'नया पेपर चाहिए या इसी में बदलाव? इसी में बदलना हो तो सवाल का नंबर बोलिए, जैसे Q3।'), 'ask')
    }
    default:
      return say(st, b("Sorry, I didn't follow that. You could say “make Q3 harder”, “add two MCQs” or “remove Q5”.", 'माफ़ कीजिए, समझ नहीं पाया। जैसे बोल सकते हैं “Q3 थोड़ा कठिन कर दो”, “दो MCQ और डालो” या “Q5 हटा दो”।'), 'warn')
  }
}

const HELP_SETUP = b(
  "Just tell me what you need, the way you'd tell a colleague. For example: “class 5 maths, fractions wala chapter, 20 marks”. If you don't want to choose the mix, say “you decide”.",
  'जैसे किसी साथी को बताते हैं, वैसे ही बोल दीजिए। जैसे: “क्लास 5 गणित, भिन्न वाला चैप्टर, 20 मार्क्स”। सवालों का मिक्स न चुनना हो तो बोलिए “आप ही तय कर लो”।')
const HELP_EDIT = b(
  "You can change anything by saying it. For example: “make Q2 easier”, “Q3 ko chapter 4 ka bana do”, “add two more MCQs”, “remove Q5”, “Q4 ko 3 marks ka kar do”, “add one match the following”, or “read Q3”. To add a question of your own, say “My own question:” and then the question. “Set B banao” gives a second set, and “board pe dikhao” shows the paper large for the class. When the copies come in, say “marks entry”.",
  'जो बदलना हो, बस बोल दीजिए। जैसे: “Q2 आसान कर दो”, “Q3 को चैप्टर 4 का बना दो”, “दो MCQ और डालो”, “Q5 हटा दो”, “Q4 को 3 मार्क्स का कर दो”, “एक मिलान वाला सवाल जोड़ो”, या “Q3 पढ़ो”। अपना सवाल जोड़ना हो तो बोलिए “मेरा सवाल:” और फिर सवाल। “सेट B बनाओ” से दूसरा सेट मिलेगा, और “बोर्ड पे दिखाओ” से पेपर बड़ा करके क्लास को दिखा सकते हैं। कॉपियाँ आ जाएँ तो बोलिए “मार्क्स एंट्री”।')

/** Adds the teacher's line to the conversation and picks the reply language. */
function hear(prev: State, text: string): State {
  // Keep the teacher's language unless this line clearly says otherwise ("haan", "undo" or a list of marks says nothing).
  const g = guessLang(text)
  const replyLang: ReplyLang = prev.replyPref !== 'auto' ? prev.replyPref
    : g ?? (prev.turns.some(t => t.who === 'teacher') ? prev.replyLang : 'en')
  return { ...prev, fetchFailed: false, fetchTries: 0, retry: undefined, retried: false, delegated: false, replyLang, turns: [...prev.turns, { id: ++turnId, who: 'teacher', text, lang: replyLang }] }
}

/** True when the last reply means "I could not follow that line" (not a real check like a wrong total). */
export function didNotUnderstand(st: State): boolean {
  const t = st.turns[st.turns.length - 1]
  if (!t || t.who !== 'assistant' || t.tone !== 'warn') return false
  return /didn't get that|didn't follow that|didn't catch|समझ नहीं आया|समझ नहीं पाया|मार्क्स समझ नहीं आए/.test(t.text)
}

/**
 * Runs commands that the LLM read out of a loose sentence. The engine still does all the work,
 * so the paper still comes from the bank and every total is still added by code.
 * Several edits in one sentence become one red-pen change (one "haan", one undo).
 */
export function respondIntents(prev: State, raw: string, intents: Intent[], say_?: string): State {
  const text = raw.trim()
  if (!text) return prev
  let st = hear(prev, text)
  if (!intents.length) return say_ ? say(st, b(say_, say_), 'normal') : respondAfterHear(st, text)
  if (!st.paper) {
    // Fold every detail in the sentence into one spec, then ask for whatever is still missing.
    const specs = intents.filter(i => i.kind === 'spec' || i.kind === 'lang')
    if (specs.length === intents.length) {
      const spec = specs.reduce<SpecPartial>((a, i) => i.kind === 'spec' ? mergeSpec(a, i.spec) : { ...a, lang: (i as { lang: PaperLang }).lang }, {})
      return handleSetup(st, { kind: 'spec', spec })
    }
    return handleSetup(st, intents[0])
  }
  if (st.mode === 'marks') {
    const word = ({ confirm: 'haan', reject: 'nahi', undo: 'undo', help: 'help' } as Partial<Record<Intent['kind'], string>>)[intents[0].kind]
    if (word) return respondAfterHear(st, word)
    return handleEdit({ ...st, mode: 'paper' }, intents[0], text)
  }
  if (intents.length === 1) return handleEdit(st, intents[0], text)

  const ask = st.confirmEdits
  const before = st
  const from = st.turns.length
  let cur: State = { ...st, confirmEdits: false }
  for (const it of intents) cur = handleEdit(cur, it, text)
  const replies = cur.turns.slice(from)
  const msg = replies.map(t => t.text).join(' ')
  const tone: Turn['tone'] = replies.some(t => t.tone === 'warn') ? 'warn' : 'done'
  cur = { ...cur, confirmEdits: ask, turns: cur.turns.slice(0, from) }
  const changed = cur.paper !== before.paper
  if (ask && changed && cur.lastDiff && cur.paper) {
    const pending: Pending = { paper: cur.paper, diff: cur.lastDiff.diff, summary: b(msg, msg) }
    const staged: State = { ...cur, paper: before.paper, history: before.history, lastDiff: before.lastDiff, seed: cur.seed, pending }
    return say(staged, b(`${msg} Shall I keep these changes?`, `${msg} ये बदलाव रख लूँ?`), 'ask')
  }
  if (changed && cur.lastDiff) {
    // One sentence, one undo step.
    cur = { ...cur, history: [...before.history, before.paper!], lastDiff: { diff: cur.lastDiff.diff, summary: b(msg, msg) } }
  }
  return say(cur, b(msg, msg), tone)
}

/** Shows what the teacher said, but acts on a cleaned-up line (the LLM's marks line). */
export function respondAs(prev: State, shown: string, line: string): State {
  const text = shown.trim()
  if (!text || !line.trim()) return prev
  return respondAfterHear(hear(prev, text), line.trim())
}

export function respond(prev: State, raw: string): State {
  const text = raw.trim()
  if (!text) return prev
  return respondAfterHear(hear(prev, text), text)
}

function respondAfterHear(st: State, text: string): State {
  if (!st.paper && st.awaiting === 'classSubject') {
    // "3 English" means class 3; a bare "English" here is the subject, not the paper language.
    const it = parse(/\b(class|kaksha|grade|std)\b|कक्षा|क्लास/i.test(text) ? text : text.replace(/^\s*(\d{1,2})(st|nd|rd|th)?\b/i, 'class $1'), { hasPaper: false })
    if (it.kind === 'lang' && it.lang !== 'bi') return handleSetup({ ...st, awaiting: null }, { kind: 'spec', spec: { subject: it.lang === 'hi' ? 'hindi' : 'english', lang: it.lang } })
    if (it.kind === 'spec') return handleSetup({ ...st, awaiting: null }, it)
    return handleSetup(st, it)
  }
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
  if (!st.paper) return say(st, b("Let's make the paper first, then we can enter marks.", 'पहले पेपर बना लेते हैं, फिर मार्क्स भरेंगे।'), 'warn')
  const st2: State = { ...st, mode: 'marks', pending: undefined }
  const r = st2.marks.current
  const savedCount = Object.values(st2.marks.copies).filter(c => c.saved).length
  return say(st2, b(
    `Let's enter marks for class ${classLabel(st2.paper!.meta.classLevel)}. ${savedCount ? `${savedCount} of ${ROSTER.length} copies are done. ` : ''}We're on roll ${r}, ${studentName(r)}. Read me the marks, like “Q1 do, Q2 saadhe teen”, or upload a photo of the copy.`,
    `चलिए, क्लास ${classLabel(st2.paper!.meta.classLevel)} के मार्क्स भरते हैं। ${savedCount ? `${ROSTER.length} में से ${savedCount} कॉपी हो चुकी हैं। ` : ''}रोल ${r}, ${studentName(r)} की कॉपी है। मार्क्स बोलिए, जैसे “Q1 दो, Q2 साढ़े तीन”, या कॉपी की फ़ोटो डाल दीजिए।`), 'normal')
}

export function leaveMarks(st: State): State {
  return say({ ...st, mode: 'paper' }, b("Okay, back to the paper.", 'ठीक है, वापस पेपर पर।'), 'normal')
}

/** A plain line from BoloPaper, used when restoring saved work. */
export const greetBack = (st: State, text: string): State => ({ ...st, turns: [...st.turns, { id: ++turnId, who: 'assistant', text, lang: st.replyLang, tone: 'normal' }] })

export const greeting = (st: State): State =>
  say(st, b('Namaste! Which class and subject should we make a test for today?', 'नमस्ते! आज किस क्लास और किस विषय का टेस्ट बनाएँ?'), 'normal')

export type { PaperLang }

/**
 * The teacher changed a question's words right on the paper: typed, dictated with Wispr Flow, or
 * rewritten with Flow's Command Mode. Saved straight away (they wrote it themselves), undoable.
 */
export function rewordOnPaper(st: State, uid: string, lang: 'en' | 'hi', text: string, via: 'flow' | 'typed'): State {
  if (!st.paper || st.pending) return st
  const r = rewordQ(st.paper, uid, lang, text)
  if (!r.ok) return st
  const n = r.diff.after![0].n
  const how = via === 'flow' ? b(' with Wispr Flow', ' Wispr Flow से') : b('', '')
  const summary = b(`Q${n}'s wording changed${how.en}.`, `Q${n} के शब्द बदले${how.hi}।`)
  const teacher: Turn = { id: ++turnId, who: 'teacher', text: `✎ Q${n}: ${text.trim().slice(0, 140)}`, lang: st.replyLang, via }
  return say({ ...commit(st, r.paper, r.diff, summary), turns: [...st.turns, teacher] },
    b(`Done, Q${n} now reads the way you wrote it${how.en}. Say “undo” to bring back the old wording.`, `हो गया, Q${n} अब वैसा है जैसा आपने लिखा${how.hi}। पुराना चाहिए तो “वापस” बोलिए।`), 'done')
}
