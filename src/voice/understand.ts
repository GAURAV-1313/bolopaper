// When the rule-based parser cannot follow a loosely worded line, ask the server's LLM to turn it
// into engine commands. The LLM is a backup, not the first stop: it costs money and a second.

import { didNotUnderstand, type State } from '../engine/assistant'
import { numbered } from '../engine/paper'
import { ownQuestions, type Intent, type SpecPartial } from '../engine/parse'
import { BOOK, CHAPTERS, type QType } from '../data/bank'

export interface LlmCommand {
  kind: Intent['kind']
  q: number | null
  q2: number | null
  type: QType | null
  chapter: number | null
  shift: 'easier' | 'harder' | null
  count: number | null
  marks: number | null
  paper_lang: 'en' | 'hi' | 'bi' | null
  spec: null | {
    class_level: number | null; subject: string | null; chapters: number[] | null
    mcq: number | null; fill: number | null; match: number | null; short: number | null; numerical: number | null; long: number | null
    total_marks: number | null; duration_min: number | null; paper_lang: 'en' | 'hi' | 'bi' | null; topic: string | null
  }
}
export interface LlmAnswer { commands: LlmCommand[]; marks_line: string | null; say: string | null }

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length

/** Words that show the teacher already answered what BoloPaper is now asking for. */
const MENTIONS: Partial<Record<NonNullable<State['awaiting']>, RegExp>> = {
  classSubject: /./,
  chapters: /chapter|chap\b|adhyay|paath|अध्याय|पाठ|wala|wale|wali|topic|force|bal\b|pressure|daab|electric|bijli|magnet|cyclone|toofan/,
  pattern: /mcq|fill|blank|match|rikt|milan|short|long|numerical|sawal|sawaal|question|prashn|प्रश्न|सवाल|objective|bada|chhota|lamba/,
  lang: /english|hindi|angrezi|dono|both|bilingual|हिंदी|अंग्रेज़ी|दोनों/,
}

/**
 * Should this line go to the LLM? Only when the rules clearly failed or likely missed something:
 *  - the engine said it did not understand;
 *  - while setting up, the line moved nothing forward;
 *  - while editing, a long line (often two or three changes at once, which the rules read as one).
 * Marks entry stays on the rules unless they fail: marks must be exact and cheap.
 */
export function needsLlm(before: State, after: State, text: string): boolean {
  if (words(text) > 60) return false // a long ramble is background talk, not a command
  if (before.paper && ownQuestions(text)) return false // the teacher's own words are kept as they said them
  if (didNotUnderstand(after)) return true
  if (before.mode === 'marks') return false
  if (!before.paper && !after.paper) {
    const moved = JSON.stringify(after.spec) !== JSON.stringify(before.spec) || after.awaiting !== before.awaiting
    // Asked "which chapter?" and the answer has no number: it is a topic, which only the LLM can place.
    if (before.awaiting === 'chapters' && /[a-z\u0900-\u097f]{4,}/i.test(text.replace(/chapters?|adhyay|अध्याय/gi, ''))) return true
    if (!moved) return words(text) >= 3
    // It asks again for something the teacher did mention, in words the rules missed ("force wala chapter").
    const asked = after.awaiting && MENTIONS[after.awaiting]
    return !!asked && asked.test(text.toLowerCase())
  }
  if (before.paper && after.paper) return words(text) >= 10
  return false
}

/** The screen, as the LLM needs to see it. */
export function contextFor(st: State) {
  const last = [...st.turns].reverse().find(t => t.who === 'assistant')
  return {
    mode: st.mode,
    bank: { classLevel: BOOK.classLevel, subject: BOOK.subject.en, chapters: CHAPTERS.map(c => `${c.n}: ${c.title.en}`), canWrite: !!st.canGenerate },
    hasPaper: !!st.paper,
    spec: st.spec,
    awaiting: st.awaiting,
    lastReply: last?.text,
    pending: st.pending?.summary.en,
    paperLang: st.paper?.meta.lang,
    lastTouched: st.paper ? numbered(st.paper).find(x => x.item.uid === st.lastTouchedUid)?.n : undefined,
    questions: st.paper ? numbered(st.paper).map(x => ({ n: x.n, section: x.section, si: x.sectionIndex, type: x.q.type, chapter: x.q.chapter, marks: x.item.marks, level: x.q.level, text: x.q.text.en.slice(0, 60) })) : undefined,
    marks: st.mode === 'marks' ? { roll: st.marks.current } : undefined,
  }
}

export async function askLlm(text: string, st: State, ms = 9000): Promise<LlmAnswer | null> {
  const ac = new AbortController()
  const t = window.setTimeout(() => ac.abort(), ms)
  try {
    const r = await fetch('/api/understand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, ctx: contextFor(st) }), signal: ac.signal })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  } finally {
    window.clearTimeout(t)
  }
}

const nn = <T,>(v: T | null | undefined): T | undefined => (v === null ? undefined : v)

/** LLM commands → engine intents. Anything malformed is dropped, so the engine never sees junk. */
export function toIntents(cmds: LlmCommand[]): Intent[] {
  const out: Intent[] = []
  for (const c of cmds) {
    const ref = c.q ? { n: c.q } : null
    switch (c.kind) {
      case 'spec': {
        const s = c.spec
        if (!s) break
        const counts: SpecPartial['counts'] = {}
        for (const t of ['mcq', 'fill', 'match', 'short', 'numerical', 'long'] as const) if (s[t] !== null && s[t]! >= 0) counts[t] = s[t]!
        const spec: SpecPartial = {
          classLevel: nn(s.class_level), subject: nn(s.subject) ?? undefined,
          chapters: s.chapters?.length ? s.chapters : undefined,
          counts: Object.keys(counts).length ? counts : undefined,
          totalMarks: nn(s.total_marks), durationMin: nn(s.duration_min), lang: nn(s.paper_lang), topic: nn(s.topic) ?? undefined,
        }
        Object.keys(spec).forEach(k => spec[k as keyof SpecPartial] === undefined && delete spec[k as keyof SpecPartial])
        if (Object.keys(spec).length) out.push({ kind: 'spec', spec })
        break
      }
      case 'replace': if (ref) out.push({ kind: 'replace', ref, type: nn(c.type), chapter: nn(c.chapter), levelShift: c.shift === 'easier' ? -1 : c.shift === 'harder' ? 1 : undefined }); break
      case 'remove': if (ref) out.push({ kind: 'remove', ref }); break
      case 'read': if (ref) out.push({ kind: 'read', ref }); break
      case 'setMarks': if (ref && c.marks !== null) out.push({ kind: 'setMarks', ref, marks: c.marks }); break
      case 'swap': if (ref && c.q2) out.push({ kind: 'swap', a: ref, b: { n: c.q2 } }); break
      case 'add': if (c.type) out.push({ kind: 'add', type: c.type, count: Math.max(1, Math.min(10, c.count ?? 1)), chapter: nn(c.chapter) }); break
      case 'lang': if (c.paper_lang) out.push({ kind: 'lang', lang: c.paper_lang }); break
      case 'confirm': case 'reject': case 'undo': case 'help': case 'whatChanged': case 'total': case 'restart': case 'toMarks': case 'sets': case 'board':
        out.push({ kind: c.kind } as Intent); break
    }
  }
  return out
}
