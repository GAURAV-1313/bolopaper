// Rule-based parser. It only turns words into a structured intent; it never decides content.
// Works on English, Hinglish (Latin script) and Hindi (Devanagari), after normalize().

import type { Level, QType } from '../data/bank'
import { normalize, ordinalValue, parseNumberAt, tokens } from './normalize'
import type { Counts, PaperLang } from './paper'

export interface Ref {
  n?: number
  section?: string
  sectionIndex?: number
  last?: boolean
  pronoun?: boolean
}

export type Intent =
  | { kind: 'confirm' }
  | { kind: 'reject' }
  | { kind: 'undo' }
  | { kind: 'help' }
  | { kind: 'whatChanged' }
  | { kind: 'total' }
  | { kind: 'restart' }
  | { kind: 'read'; ref: Ref }
  | { kind: 'spec'; spec: SpecPartial }
  | { kind: 'replace'; ref: Ref; type?: QType; chapter?: number; levelShift?: -1 | 1 }
  | { kind: 'remove'; ref: Ref }
  | { kind: 'add'; type: QType; count: number; chapter?: number }
  | { kind: 'setMarks'; ref: Ref; marks: number }
  | { kind: 'swap'; a: Ref; b: Ref }
  | { kind: 'lang'; lang: PaperLang }
  | { kind: 'toMarks' }
  | { kind: 'delegate' }
  | { kind: 'sets' }
  | { kind: 'board' }
  | { kind: 'addOwn'; items: { text: string; marks?: number }[] }
  | { kind: 'unknown' }

export interface SpecPartial {
  classLevel?: number
  subject?: string
  topic?: string // a chapter named by its topic, as a hint for writing new questions
  fresh?: boolean // write new questions even if some are stored
  chapters?: number[]
  allChapters?: boolean
  counts?: Partial<Counts>
  totalMarks?: number
  lang?: PaperLang
  durationMin?: number
  level?: Level
}

const TYPE_WORDS: [string[], QType][] = [
  [['mcq', 'mcqs', 'mcqz', 'objective', 'objectives', 'bahuvikalpiy', 'choice', 'multiple'], 'mcq'],
  [['fill', 'fills', 'fillup', 'fillups', 'blank', 'blanks', 'rikt'], 'fill'],
  [['match', 'matching', 'milan', 'sumelit'], 'match'],
  [['short', 'shorts', 'chhote', 'chota', 'chhota', 'laghu', 'saa', 'sa'], 'short'],
  [['numerical', 'numericals', 'numeric', 'numerics', 'sankhyatmak', 'calculation', 'calculations', 'sum', 'sums'], 'numerical'],
  [['long', 'longs', 'bade', 'bada', 'deergh', 'dirgh', 'laa', 'la'], 'long'],
]
const typeOf = (w: string | undefined): QType | null => {
  if (!w) return null
  for (const [words, t] of TYPE_WORDS) if (words.includes(w)) return t
  return null
}

const Q_WORDS = ['q', 'question', 'questions', 'ques', 'sawaal', 'sawal', 'savaal', 'savaal', 'prashn', 'prashna', 'prasn', 'que']
const has = (t: string[], ...ws: string[]) => ws.some(w => t.includes(w))
const hasSeq = (s: string, ...phrases: string[]) => phrases.some(p => new RegExp(`(^| )${p}( |$)`).test(s))

const CONFIRM = ['haan', 'han', 'ha', 'yes', 'yeah', 'yep', 'ok', 'okay', 'theek', 'thik', 'sahi', 'confirm', 'done', 'bilkul', 'kar', 'karo', 'save', 'rakho', 'rakh']
const REJECT = ['nahi', 'nahin', 'na', 'no', 'nope', 'cancel', 'mat', 'rehne', 'chhodo', 'galat']

/** Finds a question reference: "q 3", "question 3", "teesra sawaal", "last question", "section b ka q 2", "this one". */
export function findRefs(t: string[]): { ref: Ref; at: number }[] {
  const refs: { ref: Ref; at: number }[] = []
  for (let i = 0; i < t.length; i++) {
    const w = t[i]
    // section b ... q 2 / section b ka doosra
    if (w === 'section' && t[i + 1] && /^[a-f]$/.test(t[i + 1])) {
      const section = t[i + 1].toUpperCase()
      for (let j = i + 2; j < Math.min(t.length, i + 7); j++) {
        const ord = ordinalValue(t[j])
        if (ord) { refs.push({ ref: { section, sectionIndex: ord }, at: i }); i = j; break }
        if (Q_WORDS.includes(t[j])) {
          let k = j + 1
          if (t[k] === 'number' || t[k] === 'no' || t[k] === 'no.') k++
          const num = parseNumberAt(t, k)
          if (num) { refs.push({ ref: { section, sectionIndex: num.value }, at: i }); i = k; break }
        }
      }
      continue
    }
    if (Q_WORDS.includes(w)) {
      let k = i + 1
      if (t[k] === 'number' || t[k] === 'no' || t[k] === 'no.' || t[k] === 'sankhya') k++
      const num = parseNumberAt(t, k)
      if (num && Number.isInteger(num.value)) { refs.push({ ref: { n: num.value }, at: i }); continue }
      // "teesra sawaal" → ordinal before the word
      const ord = ordinalValue(t[i - 1])
      if (ord) { refs.push({ ref: { n: ord }, at: i - 1 }); continue }
      if (t[i - 1] === 'last' || t[i - 1] === 'aakhri' || t[i - 1] === 'akhri' || t[i - 1] === 'antim') { refs.push({ ref: { last: true }, at: i - 1 }); continue }
      if (['this', 'that', 'is', 'us', 'ye', 'yeh', 'woh', 'wo', 'vo'].includes(t[i - 1])) { refs.push({ ref: { pronoun: true }, at: i - 1 }); continue }
    }
    // "number 3" alone, e.g. "number 3 hatao"
    if ((w === 'number' || w === 'no') && i === 0) {
      const num = parseNumberAt(t, i + 1, false)
      if (num) refs.push({ ref: { n: num.value }, at: i })
    }
    // Ordinal with no noun after it: "teesra badlo", "the third one"
    const ord = ordinalValue(w)
    if (ord && !Q_WORDS.includes(t[i + 1] ?? '') && t[i - 1] !== 'section' && !refs.some(r => r.at === i)) {
      if (!(t[i + 1] === 'chapter')) refs.push({ ref: { n: ord }, at: i })
    }
  }
  if (!refs.length && has(t, 'isko', 'ise', 'isse', 'usko', 'it', 'this', 'that')) refs.push({ ref: { pronoun: true }, at: -1 })
  return refs
}

// A number followed by a question type or "marks" is a count, not a chapter: "chapter 4 and 5, 2 mcq".
const endsList = (t: string[], k: number) => !!typeOf(t[k]) || ['marks', 'mark', 'ank', 'minute', 'minutes', 'questions', 'question', 'sawaal'].includes(t[k] ?? '')

/** Numbers that follow "chapter" (with lists and ranges): "chapter 4 aur 5", "chapters 4 to 6", "chapter 4 se 6 tak". */
export function findChapters(t: string[]): { chapters: number[]; all: boolean } {
  const out = new Set<number>()
  let all = false
  for (let i = 0; i < t.length; i++) {
    if (t[i] === 'chapter' || t[i] === 'chapters' || t[i] === 'ch' || t[i] === 'adhyay' || t[i] === 'lesson' || t[i] === 'path') {
      // "sab chapter", "all chapters", "teeno chapter"
      if (['all', 'sab', 'saare', 'sare', 'teeno', 'tino', 'teenon'].includes(t[i - 1])) all = true
      let j = i + 1
      let prev: number | null = null
      while (j < t.length) {
        if (['and', 'aur', 'or', 'number', 'no', 'ka', 'ke', 'ki', 'se', 'to', 'tak', 'till', 'through', 'evam', 'va'].includes(t[j])) {
          const isRange = ['to', 'se', 'till', 'through'].includes(t[j])
          const n = parseNumberAt(t, j + 1, false)
          // "chapter 5 aur 6 se, 10 MCQ": "se" means "from" here, and 10 is a count, not the end of a range.
          if (isRange && prev !== null && n && n.value > prev && n.value - prev < 15 && !endsList(t, j + 1 + n.len)) {
            for (let k = prev + 1; k <= n.value; k++) out.add(k)
            prev = n.value; j += 1 + n.len
            if (t[j] === 'tak') j++
            continue
          }
          if (n && Number.isInteger(n.value) && n.value < 20 && !endsList(t, j + 1 + n.len)) { out.add(n.value); prev = n.value; j += 1 + n.len; continue }
          if (t[j] === 'number' || t[j] === 'no') { j++; continue }
          break
        }
        const n = parseNumberAt(t, j, false)
        if (n && Number.isInteger(n.value) && n.value < 20 && !endsList(t, j + n.len)) { out.add(n.value); prev = n.value; j += n.len; continue }
        break
      }
    }
  }
  return { chapters: [...out].sort((a, b) => a - b), all }
}

/** "5 mcq", "teen short", "do long questions", "mcq 5" → counts by type. */
export function findCounts(t: string[]): Partial<Counts> {
  const c: Partial<Counts> = {}
  for (let i = 0; i < t.length; i++) {
    const num = parseNumberAt(t, i)
    if (num && Number.isInteger(num.value)) {
      // skip "answer"/"type"/"wale"
      let k = i + num.len
      let type = typeOf(t[k])
      if (!type && t[k] && ['ke', 'wale', 'vale', 'waale'].includes(t[k])) type = typeOf(t[k + 1])
      if (type && !(t[i - 1] === 'chapter' || t[i - 1] === 'class' || t[i - 1] === 'q')) {
        c[type] = num.value
        i = k
        continue
      }
    }
    const type = typeOf(t[i])
    if (type && c[type] === undefined) {
      // "mcq 5" but not "mcq 5 marks"
      const after = parseNumberAt(t, i + 1, false)
      if (after && Number.isInteger(after.value) && !['marks', 'mark', 'ank', 'number'].includes(t[i + 1 + after.len] ?? '')) {
        c[type] = after.value
      }
    }
  }
  return c
}

function findTotalMarks(t: string[]): number | undefined {
  for (let i = 0; i < t.length; i++) {
    if (['marks', 'mark', 'ank', 'number', 'nambar'].includes(t[i])) {
      // "20 marks ka paper", but not "5 mcq of 1 mark"
      const n = parseNumberAt(t, i - 1, false) ?? (i >= 2 ? parseNumberAt(t, i - 2, false) : null)
      if (n && n.value >= 5 && n.value <= 100 && !typeOf(t[i + 1])) return n.value
    }
    if (t[i] === 'total' || t[i] === 'kul' || t[i] === 'maximum' || t[i] === 'max') {
      const n = parseNumberAt(t, i + 1, false) ?? parseNumberAt(t, i + 2, false)
      if (n && n.value >= 5 && n.value <= 100) return n.value
    }
  }
  return undefined
}

function findDuration(t: string[]): number | undefined {
  for (let i = 0; i < t.length; i++) {
    if (['minute', 'minutes', 'min', 'mins'].includes(t[i])) {
      const n = parseNumberAt(t, i - 1)
      if (n) return n.value
    }
    if (['hour', 'hours', 'hr', 'hrs', 'ghanta', 'ghante', 'ghante'].includes(t[i])) {
      const n = parseNumberAt(t, i - 1) ?? (t[i - 1] === 'an' || t[i - 1] === 'one' ? { value: 1, len: 1 } : null)
      return Math.round((n?.value ?? 1) * 60)
    }
  }
  return undefined
}

function findLang(t: string[], s: string): PaperLang | undefined {
  const hi = has(t, 'hindi')
  const en = has(t, 'english', 'angrezi')
  if (has(t, 'bilingual', 'dono', 'both') || (hi && en)) return 'bi'
  if (hi) return 'hi'
  if (en) return 'en'
  return undefined
}

function findLevelShift(t: string[], s: string): -1 | 1 | undefined {
  if (has(t, 'easy', 'easier', 'aasaan', 'asaan', 'saral', 'simple', 'simpler', 'halka')) return -1
  if (has(t, 'hard', 'harder', 'tough', 'tougher', 'difficult', 'kathin', 'mushkil', 'tagda')) return 1
  return undefined
}

function findLevel(t: string[]): Level | undefined {
  if (has(t, 'easy', 'aasaan', 'asaan', 'saral')) return 'easy'
  if (has(t, 'hard', 'tough', 'difficult', 'kathin', 'mushkil')) return 'hard'
  if (has(t, 'medium', 'moderate', 'normal')) return 'medium'
  return undefined
}

const REPLACE_VERBS = ['replace', 'change', 'badlo', 'badal', 'badli', 'badla', 'instead', 'jagah', 'bana', 'banao', 'convert', 'switch', 'redo', 'another', 'different']
const REMOVE_VERBS = ['remove', 'delete', 'hatao', 'hata', 'nikalo', 'nikaal', 'nikal', 'drop', 'cut', 'mitao', 'hataiye']
const ADD_VERBS = ['add', 'jodo', 'jod', 'jodiye', 'daalo', 'daal', 'dalo', 'include', 'insert', 'extra', 'more']
const ADD_PHRASES = ['ek aur', 'aur ek', 'one more', 'aur do', 'aur 1', 'aur 2', 'aur 3']
const SWAP_VERBS = ['swap', 'exchange', 'adla', 'adla-badli', 'interchange']

// "My own question: What is friction? 2 marks" / "apna sawaal hai, ..." / "मेरा सवाल: ..."
// Needs a separator (colon, comma, dash) or "hai/likho/jodo" after the opening words, so ordinary edits never match.
const OWN_HEAD = /^\s*(?:please\s+)?(?:add\s+)?(?:my own question|my question|own question|add this question|apna\s+(?:khud\s+ka\s+)?(?:sawaa?l|savaal|question|prashn)|mera\s+(?:apna\s+)?(?:sawaa?l|savaal|question|prashn)|khud\s+ka\s+(?:sawaa?l|question)|(?:मेरा|अपना)\s+(?:अपना\s+)?(?:सवाल|प्रश्न))(?:\s*[:：,\-–—]\s*|\s+(?:hai|है|likho|लिखो|jodo|जोड़ो|add karo)\s*[:：,]?\s*)(.{8,})$/is
const OWN_MARKS = /[\s,;(]*(\d+(?:\.5)?|ek|do|teen|char|chaar|paanch|one|two|three|four|five|एक|दो|तीन|चार|पाँच|पांच)\s*(?:marks?|ank|अंक|मार्क्स|मार्क)(?:\s+(?:ka|ke|का|के|wala|वाला))?[\s).]*$/i
const NUM_WORD: Record<string, number> = { ek: 1, one: 1, 'एक': 1, do: 2, two: 2, 'दो': 2, teen: 3, three: 3, 'तीन': 3, char: 4, chaar: 4, four: 4, 'चार': 4, paanch: 5, five: 5, 'पाँच': 5, 'पांच': 5 }
const OWN_MANY = /^\s*(?:please\s+)?(?:add\s+)?(?:my own questions|my questions|own questions|these questions|apne\s+(?:sawaa?l|savaal|questions|prashn)|mere\s+(?:sawaa?l|savaal|questions|prashn)|ye\s+(?:sawaa?l|questions)|(?:मेरे|अपने|ये)\s+(?:सवाल|प्रश्न))(?:\s*[:：,\-–—]\s*|\s+(?:hain|hai|हैं|है|likho|लिखो|jodo|जोड़ो|add karo)\s*[:：,]?\s*)(.{8,})$/is

/**
 * One or more of the teacher's own questions. Several come as a numbered list, the way Wispr Flow
 * writes one out: "My own questions: 1. What is friction? 2 marks. 2. Define force. 1 mark".
 */
export function ownQuestions(raw: string): { text: string; marks?: number }[] | null {
  const many = OWN_MANY.exec(raw)
  if (many) {
    const parts = many[1].split(/(?:^|\s|\n)(?:q(?:uestion)?\s*)?\d{1,2}\s*[.)]\s+/i).map(x => x.trim()).filter(Boolean)
    const out = parts.map(x => ownQuestion(`my own question: ${x}`)).filter((x): x is { text: string; marks?: number } => !!x)
    return out.length ? out.slice(0, 20) : null
  }
  const one = ownQuestion(raw)
  return one ? [one] : null
}

export function ownQuestion(raw: string): { text: string; marks?: number } | null {
  const m = OWN_HEAD.exec(raw)
  if (!m) return null
  let text = m[1].trim()
  let marks: number | undefined
  const mk = OWN_MARKS.exec(text)
  if (mk) { marks = NUM_WORD[mk[1].toLowerCase()] ?? Number(mk[1]); text = text.slice(0, mk.index).trim() }
  text = text.replace(/^["“']|["”']$/g, '').replace(/[,;]$/, '').replace(/\s+(?:and|aur|और)$/i, '').trim()
  if (text.length < 8) return null
  return { text: text[0].toUpperCase() + text.slice(1), marks: marks && marks > 0 && marks <= 10 ? marks : undefined }
}

export function parse(raw: string, ctx: { hasPaper: boolean } = { hasPaper: true }): Intent {
  if (ctx.hasPaper) { const own = ownQuestions(raw); if (own) return { kind: 'addOwn', items: own } }
  // "ek chhota sa test" describes the test, it is not "one short question".
  const s = normalize(raw).replace(/\b(ek |one |a )?(chh?ot[aie]|small|short|bad[aie]|lamb[aie]|long|big)( s[aie])? (test|paper|pepar|quiz|exam)\b/g, '$4')
    // multi-word question types become one word: "fill in the blanks" → fill, "match the following" → match
    .replace(/\bfill (in )?(the )?blanks?\b|\bfill ups?\b|\b(rikt|khali|khaali) (sthan|sthaan|jagah)\b/g, 'fill')
    .replace(/\bmatch (the )?(following|columns?|pairs?)\b|\b(milan|sumelit|jodi) (karo|kijiye|karna|milao|wala|wale|vala|vale)\b|\bcolumn milao\b/g, 'match')
  const t = tokens(s)
  if (!t.length) return { kind: 'unknown' }

  // Short answers first.
  if (t.length <= 4 && !(ctx.hasPaper && findRefs(t).length)) {
    if (t.some(w => REJECT.includes(w)) && !has(t, 'kar', 'karo')) return { kind: 'reject' }
    if (t.every(w => CONFIRM.includes(w) || ['ji', 'hai', 'ho', 'gaya', 'do', 'it', 'please', 'ab', 'save', 'that', 'this'].includes(w)) && t.some(w => CONFIRM.includes(w))) return { kind: 'confirm' }
  }
  // "aap hi decide karo", "jo theek lage", "you decide": the teacher leaves the choice to BoloPaper
  if (hasSeq(s, 'aap decide', 'aap hi decide', 'aap hi tay', 'aap tay', 'aapki marzi', 'apki marzi', 'aap dekh lo', 'tum decide', 'tum dekh lo', 'tum hi',
    'jo theek lage', 'jo sahi lage', 'jaisa theek lage', 'jaisa sahi lage', 'apne hisab se', 'apne hisaab se', 'khud decide', 'khud se decide', 'kuch bhi',
    'you decide', 'you choose', 'your choice', 'up to you', 'anything is fine', 'anything works', 'whatever you think', 'default', 'standard pattern', 'normal pattern')) return { kind: 'delegate' }
  if (hasSeq(s, 'undo', 'wapas karo', 'wapas kar do', 'wapas', 'pichla wapas', 'go back', 'revert', 'pehle jaisa', 'ulta karo')) return { kind: 'undo' }
  if (hasSeq(s, 'help', 'madad', 'kya kya bol', 'what can i say', 'what can you do')) return { kind: 'help' }
  if (hasSeq(s, 'what changed', 'kya badla', 'kya change', 'what did you change', 'last change')) return { kind: 'whatChanged' }
  if (ctx.hasPaper && hasSeq(s, 'marks entry', 'enter marks', 'start marking', 'check copies', 'copies check', 'copy check', 'marks dalne', 'marks bharne', 'marks daalne', 'ank bharne', 'checking shuru', 'marking shuru', 'marks mode')) return { kind: 'toMarks' }
  if (ctx.hasPaper && hasSeq(s, 'board pe', 'board par', 'board mode', 'on the board', 'blackboard', 'black board', 'smart board', 'smartboard', 'projector', 'screen pe dikhao', 'bade screen', 'big screen', 'class ko dikhao', 'show the class')) return { kind: 'board' }
  if (ctx.hasPaper && hasSeq(s, 'set b', 'set a', 'do set', '2 set', '2 sets', 'two sets', 'dusra set', 'doosra set', 'alag set', 'sets bana', 'sets banao', 'shuffle', 'jumble')) return { kind: 'sets' }
  if (hasSeq(s, 'start over', 'new paper', 'naya paper', 'fresh paper', 'restart', 'shuru se', 'phir se shuru')) return { kind: 'restart' }

  const refs = ctx.hasPaper ? findRefs(t) : []
  const ref = refs[0]?.ref
  const { chapters, all } = findChapters(t)
  const counts = findCounts(t)
  const typeWord = t.map(typeOf).find(Boolean) ?? undefined
  const shift = findLevelShift(t, s)

  if (refs.length >= 2 && has(t, ...SWAP_VERBS)) return { kind: 'swap', a: refs[0].ref, b: refs[1].ref }

  if (ref) {
    if (has(t, ...REMOVE_VERBS)) return { kind: 'remove', ref }
    // marks change: "q 4 ke marks 3 kar do", "make q4 3 marks", "q4 ko 3 ank"
    const mi = t.findIndex(w => ['marks', 'mark', 'ank'].includes(w))
    if (mi >= 0) {
      const after = parseNumberAt(t, mi + 1)
      const before = parseNumberAt(t, mi - 1)
      const refNumAt = refs[0].at + 1
      const val = after && mi + 1 !== refNumAt ? after.value : before && mi - 1 > refNumAt ? before.value : null
      if (val !== null && !typeWord) return { kind: 'setMarks', ref, marks: val }
    }
    if (has(t, 'padho', 'sunao', 'read', 'bolo', 'repeat') || hasSeq(s, 'kya hai', 'what is')) {
      if (!has(t, ...REPLACE_VERBS) && !typeWord) return { kind: 'read', ref }
    }
    if (has(t, ...REPLACE_VERBS) || typeWord || chapters.length || shift) {
      return { kind: 'replace', ref, type: typeWord, chapter: chapters[0], levelShift: shift }
    }
  }

  // Add: "ek aur mcq chapter 5 se", "add 2 short questions"
  if (ctx.hasPaper && typeWord && (has(t, ...ADD_VERBS) || hasSeq(s, ...ADD_PHRASES)) && !has(t, 'paper', 'banao', 'bana', 'make', 'create', 'chahiye')) {
    // "do aur MCQ", "2 aur", "two more", "teen naye": the number before aur/more/naye is how many
    let count = counts[typeWord]
    if (!count) {
      for (let i = 0; i < t.length; i++) {
        if (['aur', 'more', 'naye', 'naya', 'nayi', 'extra', 'additional'].includes(t[i + 1] ?? '')) {
          const n = t[i] === 'do' ? 2 : parseNumberAt(t, i, false)?.value
          if (n && n >= 1 && n <= 20) { count = n; break }
        }
      }
    }
    return { kind: 'add', type: typeWord, count: count ?? 1, chapter: chapters[0] }
  }

  if (hasSeq(s, 'total', 'kul kitna', 'kitne marks', 'total marks', 'kitna total', 'kul ank') && !Object.keys(counts).length && !chapters.length) return { kind: 'total' }

  // Paper language change without other spec content.
  const lang = findLang(t, s)
  const spec: SpecPartial = {}
  const cls = (() => {
    const ORD: Record<string, number> = { pehli: 1, first: 1, doosri: 2, second: 2, teesri: 3, third: 3, chauthi: 4, fourth: 4, paanchvi: 5, fifth: 5, chhathi: 6, sixth: 6, saatvi: 7, seventh: 7, aathvi: 8, eighth: 8, nauvi: 9, ninth: 9, dasvi: 10, tenth: 10, gyarahvi: 11, eleventh: 11, barahvi: 12, twelfth: 12 }
    const CLASSW = ['class', 'kaksha', 'grade', 'std', 'standard']
    const ordOf = (w?: string) => {
      if (!w) return undefined
      if (ORD[w]) return ORD[w]
      const m = /^(\d{1,2})(st|nd|rd|th|थ|वीं|वी|वें|वा|वाँ)?$/.exec(w)
      return m && +m[1] >= 1 && +m[1] <= 12 ? +m[1] : undefined
    }
    for (let i = 0; i < t.length; i++) {
      if (CLASSW.includes(t[i])) {
        const n = ordOf(t[i + 1]) ?? parseNumberAt(t, i + 1, false)?.value
        if (n && n >= 1 && n <= 12) return n
        const before = ordOf(t[i - 1]); if (before) return before // "9th class", "teesri class"
      }
      if (ORD[t[i]] && ['ka', 'ki', 'ke', 'wali', 'wale', 'wala'].includes(t[i + 1])) return ORD[t[i]] // "chauthi ka hindi"
    }
    return undefined
  })()
  if (cls) spec.classLevel = cls
  // Any subject a school teaches. "social science" is not science, so the others are checked first.
  const SUBJECTS: Record<string, string> = {
    maths: 'maths', math: 'maths', mathematics: 'maths', ganit: 'maths', social: 'social science', sst: 'social science', samajik: 'social science',
    history: 'history', itihas: 'history', geography: 'geography', bhugol: 'geography', civics: 'civics', politics: 'political science',
    sanskrit: 'sanskrit', evs: 'evs', environmental: 'evs', paryavaran: 'evs', computer: 'computer science', computers: 'computer science',
    physics: 'physics', chemistry: 'chemistry', biology: 'biology', economics: 'economics', accounts: 'accountancy', accountancy: 'accountancy',
    business: 'business studies', urdu: 'urdu', punjabi: 'punjabi', marathi: 'marathi', bangla: 'bangla', bengali: 'bangla', tamil: 'tamil',
    telugu: 'telugu', gujarati: 'gujarati', gk: 'general knowledge', drawing: 'art', art: 'art', moral: 'moral science',
  }
  const subj = t.find(w => SUBJECTS[w])
  if (subj) spec.subject = SUBJECTS[subj]
  else if (has(t, 'science', 'vigyan')) spec.subject = 'science'
  // "English" and "Hindi" are a subject or the language of the paper.
  // Subject: "class 3 english ka paper", "hindi ka test". Language: "english mein", "hindi aur english dono".
  let subjLang: 'english' | 'hindi' | undefined
  if (!spec.subject && !has(t, 'dono', 'both', 'bilingual')) {
    const AFTER_LANG = ['mein', 'me', 'main', 'in', 'medium', 'bhasha', 'language', 'madhyam']
    const AFTER_SUBJ = ['ka', 'ki', 'ke', 'subject', 'vishay', 'paper', 'pepar', 'test', 'exam', 'question', 'prashn']
    for (const w of ['english', 'angrezi', 'hindi']) {
      const i = t.indexOf(w)
      if (i < 0 || AFTER_LANG.includes(t[i + 1]) || t[i - 1] === 'in') continue
      if (AFTER_SUBJ.includes(t[i + 1]) || t[i - 1] === 'subject' || t[i - 1] === 'vishay' || cls) { subjLang = w === 'hindi' ? 'hindi' : 'english'; break }
    }
  }
  if (subjLang) spec.subject = subjLang
  if (chapters.length) spec.chapters = chapters
  if (all) spec.allChapters = true
  if (Object.keys(counts).length) spec.counts = counts
  // "naye likho", "khud se likho", "bank se nahi": the teacher wants freshly written questions.
  if (hasSeq(s, 'naye likho', 'naya likho', 'khud likho', 'khud se likho', 'bank se nahi', 'bank nahi', 'naye sawal', 'naye sawaal', 'naye prashn', 'new questions', 'fresh questions', 'write new')) spec.fresh = true
  const tm = findTotalMarks(t); if (tm) spec.totalMarks = tm
  const d = findDuration(t); if (d) spec.durationMin = d
  const lv = findLevel(t); if (lv && Object.keys(spec).length) spec.level = lv
  if (subjLang) {
    // An English paper is in English and a Hindi paper in Hindi, unless another language is named with "mein".
    const other = subjLang === 'english' ? 'hindi' : 'english'
    const i = t.indexOf(other)
    spec.lang = i >= 0 && ['mein', 'me', 'main', 'medium'].includes(t[i + 1]) ? (other === 'hindi' ? 'hi' : 'en') : subjLang === 'hindi' ? 'hi' : 'en'
  } else if (lang) spec.lang = lang

  const specKeys = Object.keys(spec).filter(k => k !== 'lang')
  if (!specKeys.length && lang) return { kind: 'lang', lang }
  if (Object.keys(spec).length) return { kind: 'spec', spec }

  if (t.some(w => REJECT.includes(w))) return { kind: 'reject' }
  if (t.some(w => CONFIRM.includes(w)) && t.length <= 6) return { kind: 'confirm' }
  return { kind: 'unknown' }
}
