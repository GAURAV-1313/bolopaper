// The growing question bank. When a teacher asks for a class, subject or chapter that is not
// stored yet, a language model writes the questions once. They are saved under corpus/ and every
// later request reuses them, so nothing is written (or paid for) twice.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const DIR = fileURLToPath(new URL('../corpus/', import.meta.url))
const TYPES = ['mcq', 'fill', 'match', 'short', 'numerical', 'long']
const MARKS = { mcq: 1, fill: 1, match: 4, short: 2, numerical: 3, long: 5 }
const BASE = { mcq: 5, fill: 2, match: 1, short: 3, numerical: 2, long: 2 } // a small spare, so edits have something to swap in
const LETTER = { mcq: 'm', fill: 'f', match: 't', short: 's', numerical: 'n', long: 'l' }
const MAX_PER_TYPE = 30 // per type, per chapter, per request: a safety limit, not a bank limit

const slug = s => String(s || 'science').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, '-').replace(/^-|-$/g, '') || 'science'
const fileOf = (cls, subj) => join(DIR, `class-${cls}-${slug(subj)}.json`)

export async function readPack(cls, subj) {
  try { return JSON.parse(await readFile(fileOf(cls, subj), 'utf8')) }
  catch { return { classLevel: cls, subject: slug(subj), subjectLabel: null, chapters: [], questions: [] } }
}

const bi = { type: 'object', additionalProperties: false, required: ['en', 'hi'], properties: { en: { type: 'string' }, hi: { type: 'string' } } }
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['subject_label', 'chapter_title', 'questions'],
  properties: {
    subject_label: bi,
    chapter_title: bi,
    questions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['type', 'level', 'text', 'options', 'answer_index', 'pairs', 'answer', 'steps'],
        properties: {
          type: { type: 'string', enum: TYPES },
          level: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          text: bi,
          options: { anyOf: [{ type: 'null' }, { type: 'array', items: bi }] },
          answer_index: { type: ['integer', 'null'] },
          pairs: { anyOf: [{ type: 'null' }, { type: 'array', items: { type: 'object', additionalProperties: false, required: ['left', 'right'], properties: { left: bi, right: bi } } }] },
          answer: bi,
          steps: { anyOf: [{ type: 'null' }, { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'marks'], properties: { text: bi, marks: { type: 'number' } } } }] },
        },
      },
    },
  },
}

const PROMPT = `You write school test questions for Indian teachers, following the NCERT syllabus for the given class and subject.
Write exactly the questions asked for, for one chapter. Every text is given twice: "en" in English and "hi" in natural Hindi in Devanagari (keep numbers, units and symbols the same in both).
Rules:
- Stay inside the chapter. If a topic is given, the chapter is about that topic. If you are not sure what the chapter covers, use the topic; if there is none, use the most standard NCERT chapter with that number.
- chapter_title is the chapter's name. subject_label is the subject's name.
- mcq: 1 mark. Exactly 4 options, one clearly correct; answer_index is its position from 0; answer repeats the correct option. steps is null.
- fill: 1 mark, one sentence with exactly one blank written as ________ (eight underscores); answer is the missing word or words. steps: 1 step of 1 mark.
- match: 4 marks. text is the instruction, like "Match Column A with Column B." pairs: exactly 4 pairs, left and right, each right item matching only its own left item; keep each side short. answer sums them up in a few words. steps is null.
- short: 2 marks, answerable in 2 or 3 sentences. steps: 2 steps of 1 mark each saying what earns each mark.
- numerical: 3 marks, a calculation with given values and a definite numeric answer with unit. steps: formula 1, substitution 1, answer with unit 1. Only for subjects with calculations; if the subject has none, write a short reasoning or data question that still earns 3 marks in 3 steps.
- long: 5 marks. steps: 3 to 5 steps whose marks add up to 5.
- pairs is null for every type except match.
- For fill, short, numerical and long: options is null and answer_index is null. answer is a model answer a teacher can mark against.
- Mix easy, medium and hard. Vary what is asked; do not repeat or reword a question from the list of questions that already exist.
- Check every fact and every calculation before you answer. Plain text only, no markdown.`

/**
 * Make sure the stored pack has enough questions for this request, writing what is missing.
 * `call(messages, schema)` is the server's LLM helper and returns the parsed JSON, or throws.
 */
export async function ensure(need, call) {
  const cls = Math.max(1, Math.min(12, Number(need.classLevel) || 8))
  const subj = slug(need.subject)
  const chapters = [...new Set((need.chapters ?? []).map(Number).filter(n => n > 0 && n < 40))].slice(0, 4)
  const pack = await readPack(cls, subj)
  if (!chapters.length) return { pack, written: 0 }
  const builtin = need.builtin ?? {}
  const jobs = []
  for (const ch of chapters) {
    const ask = {}
    for (const t of TYPES) {
      const per = Math.ceil((Number(need.want?.[t]) || 0) / chapters.length)
      const stored = pack.questions.filter(q => q.chapter === ch && q.type === t).length
      const anyWant = TYPES.some(x => Number(need.want?.[x]) > 0)
      const extra = per ? Math.min(MAX_PER_TYPE, per) : anyWant ? 0 : (t === 'mcq' ? 3 : 1)
      const target = need.fresh ? stored + extra : Math.min(stored + MAX_PER_TYPE, Math.max(BASE[t], per + 2))
      const have = pack.questions.filter(q => q.chapter === ch && q.type === t).length + (Number(builtin?.[ch]?.[t]) || 0)
      if (have < target) ask[t] = target - have
    }
    if (Object.keys(ask).length) jobs.push({ ch, ask })
  }
  let written = 0
  await Promise.all(jobs.map(async ({ ch, ask }) => {
    const known = pack.chapters.find(c => c.n === ch)
    const existing = pack.questions.filter(q => q.chapter === ch).map(q => `- ${q.text.en.slice(0, 90)}`).join('\n')
    const user = [
      `Class ${cls}, subject: ${subj.replace(/-/g, ' ')}, chapter ${ch}${known ? ` (${known.title.en})` : need.topic ? ` (topic: ${String(need.topic).slice(0, 80)})` : ''}.`,
      `Write: ${TYPES.filter(t => ask[t]).map(t => `${ask[t]} ${t}`).join(', ')}.`,
      need.level ? `Make every one of them ${need.level}.` : '',
      existing ? `Questions that already exist (write different ones):\n${existing}` : '',
    ].filter(Boolean).join('\n')
    const out = await call([{ role: 'system', content: PROMPT }, { role: 'user', content: user }], SCHEMA)
    if (!known) pack.chapters.push({ n: ch, title: clean(out.chapter_title) })
    pack.subjectLabel ??= clean(out.subject_label)
    for (const q of out.questions ?? []) {
      const good = tidy(q)
      if (!good) continue
      const k = pack.questions.filter(x => x.chapter === ch && x.type === good.type).length + 1
      pack.questions.push({ id: `ai-${cls}-${subj}-c${ch}-${LETTER[good.type]}${k}`, chapter: ch, ...good, verified: false, source: 'ai' })
      written++
    }
  }))
  if (written) {
    pack.chapters.sort((a, b) => a.n - b.n)
    await mkdir(DIR, { recursive: true })
    await writeFile(fileOf(cls, subj), JSON.stringify(pack, null, 1))
  }
  pack.subjectLabel ??= { en: subj.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), hi: subj }
  return { pack, written }
}

/** A question the teacher dictated: stored as they said it, for later papers of this class and subject. */
export async function storeOwn(body) {
  const cls = Math.max(1, Math.min(12, Number(body?.classLevel) || 0))
  const q = body?.question
  if (!cls || !q || typeof q.text?.en !== 'string' || q.text.en.length < 8 || q.text.en.length > 600 || !TYPES.includes(q.type)) return false
  const subj = slug(body.subject)
  const pack = await readPack(cls, subj)
  if (pack.questions.some(x => x.id === q.id || x.text.en === q.text.en)) return true
  pack.questions.push({ id: String(q.id).slice(0, 40), chapter: Number(q.chapter) || 1, type: q.type, level: 'medium', text: clean(q.text), answer: clean(q.answer), verified: false, source: 'teacher' })
  pack.subjectLabel ??= body.subjectLabel ? clean(body.subjectLabel) : null
  await mkdir(DIR, { recursive: true })
  await writeFile(fileOf(cls, subj), JSON.stringify(pack, null, 1))
  return true
}

const clean = b => ({ en: String(b?.en ?? '').trim(), hi: String(b?.hi ?? '').trim() })
const full = b => b.en.length > 1 && b.hi.length > 1

/** Keep only well-formed questions; repair what can be repaired safely. */
function tidy(q) {
  if (!TYPES.includes(q.type)) return null
  const text = clean(q.text), answer = clean(q.answer)
  if (!full(text) || text.en.length < 12) return null
  const base = { type: q.type, level: ['easy', 'medium', 'hard'].includes(q.level) ? q.level : 'medium', text, answer }
  if (q.type === 'mcq') {
    const options = (q.options ?? []).map(clean)
    const i = Number(q.answer_index)
    if (options.length !== 4 || !options.every(full) || !(i >= 0 && i < 4)) return null
    return { ...base, options, answerIndex: i, answer: options[i] }
  }
  if (q.type === 'match') {
    const pairs = (q.pairs ?? []).map(p => ({ left: clean(p.left), right: clean(p.right) })).filter(p => full(p.left) && full(p.right))
    if (pairs.length < 4) return null
    pairs.length = 4
    return { ...base, answer: full(answer) ? answer : { en: 'Each item matched with its pair', hi: 'हर पद का सही मिलान' }, pairs, steps: pairs.map(p => ({ text: p.left, marks: 1 })) }
  }
  if (!full(answer)) return null
  if (q.type === 'fill' && !/_{3,}/.test(text.en)) return null
  let steps = (q.steps ?? []).map(s => ({ text: clean(s.text), marks: Number(s.marks) })).filter(s => full(s.text) && s.marks > 0)
  const sum = steps.reduce((a, s) => a + s.marks, 0)
  if (!steps.length || sum !== MARKS[q.type]) steps = [{ text: answer, marks: MARKS[q.type] }] // marks must add up, always
  return { ...base, steps }
}
