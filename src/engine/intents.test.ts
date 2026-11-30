// The LLM path: commands read out of a loose sentence must run through the same engine.
import { describe, expect, it } from 'vitest'
import { didNotUnderstand, initialState, respond, respondIntents, type State } from './assistant'
import { numbered, total } from './paper'
import { needsLlm, toIntents, type LlmCommand } from '../voice/understand'

const cmd = (c: Partial<LlmCommand>): LlmCommand => ({ kind: 'confirm', q: null, q2: null, type: null, chapter: null, shift: null, count: null, marks: null, paper_lang: null, spec: null, ...c })
const paper = (): State => {
  let s = respond(initialState(), 'Chapter 5 aur 6, 5 MCQ, 3 short, 1 numerical, 1 long, English')
  if (!s.paper) s = respond(s, 'haan')
  expect(s.paper).toBeTruthy()
  return s
}

describe('LLM commands through the engine', () => {
  it('folds a loose setup sentence into one spec and builds the paper', () => {
    const intents = toIntents([cmd({ kind: 'spec', spec: { class_level: 8, subject: 'Science', chapters: [5], mcq: 5, fill: null, match: null, short: 2, numerical: null, long: 1, total_marks: null, duration_min: null, paper_lang: 'en', topic: null } })])
    const s = respondIntents(initialState(), 'force wale chapter ka test, paanch MCQ, do short, ek bada', intents)
    expect(s.paper).toBeTruthy()
    expect(numbered(s.paper!).length).toBe(8)
    expect(s.turns[0].text).toBe('force wale chapter ka test, paanch MCQ, do short, ek bada')
  })

  it('turns two edits in one sentence into one red-pen change with one yes', () => {
    const s0 = paper()
    const n = numbered(s0.paper!).length
    const s1 = respondIntents(s0, 'Q2 hata do aur ek long add karo', toIntents([cmd({ kind: 'remove', q: 2 }), cmd({ kind: 'add', type: 'long', count: 1 })]))
    expect(s1.pending).toBeTruthy()
    expect(s1.paper).toBe(s0.paper) // nothing saved until "haan"
    expect(numbered(s1.pending!.paper).length).toBe(n) // one out, one in
    const s2 = respond(s1, 'haan')
    expect(s2.pending).toBeUndefined()
    expect(total(s2.paper!)).toBe(total(s0.paper!) - numbered(s0.paper!)[1].item.marks + 5)
    const s3 = respond(s2, 'undo') // one sentence, one undo
    expect(s3.paper).toBe(s0.paper)
  })

  it('says a short answer when there is nothing to do', () => {
    const s = respondIntents(initialState(), 'kaunse chapters hain?', [], 'Chapter 4, 5 aur 6 hain.')
    expect(s.turns[s.turns.length - 1].text).toBe('Chapter 4, 5 aur 6 hain.')
  })

  it('drops malformed commands instead of passing junk to the engine', () => {
    expect(toIntents([cmd({ kind: 'remove' }), cmd({ kind: 'setMarks', q: 2 }), cmd({ kind: 'add' })])).toEqual([])
  })

  it('calls the LLM only when the rules fail or a long edit line may hold several changes', () => {
    const s0 = initialState()
    const vague = 'mujhe na force wala kuch chahiye'
    expect(needsLlm(s0, respond(s0, vague), vague)).toBe(true)
    const clear = 'Chapter 5, 5 MCQ'
    expect(needsLlm(s0, respond(s0, clear), clear)).toBe(false)
    const p = paper()
    expect(needsLlm(p, respond(p, 'Q3 hatao'), 'Q3 hatao')).toBe(false)
    expect(didNotUnderstand(respond(p, 'blah blah'))).toBe(true)
  })
})

describe('own questions stay with the rules', () => {
  it('never sends a dictated question to the LLM', async () => {
    const { needsLlm } = await import('../voice/understand')
    const { initialState, respond } = await import('./assistant')
    const before = respond(initialState(), 'Class 8 Science, chapter 5, 2 MCQ, 1 short, English')
    const line = 'My own question: Why do we slip on a wet floor? 2 marks'
    expect(needsLlm(before, respond(before, line), line)).toBe(false)
  })
})
