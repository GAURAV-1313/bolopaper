import { describe, expect, it } from 'vitest'
import { DEMO_STEPS, demoStateAt, LANG_SAMPLES, MARKS_CHECKS, marksCheckReply } from '../data/demoScript'
import { initialState, respond } from './assistant'
import { numbered } from './paper'

const last = (s: ReturnType<typeof demoStateAt>) => s.turns[s.turns.length - 1]

describe('landing demo script', () => {
  it('builds a 5-question bilingual paper from one sentence', () => {
    const s = demoStateAt(1)
    expect(s.paper).toBeDefined()
    expect(numbered(s.paper!)).toHaveLength(5)
    expect(s.paper!.meta.lang).toBe('bi')
  })
  it('stages the change in red pen, then saves it on haan', () => {
    const s2 = demoStateAt(2)
    expect(s2.pending?.diff.kind).toBe('replace')
    const s3 = demoStateAt(3)
    expect(s3.pending).toBeUndefined()
    expect(s3.paper!.version).toBeGreaterThan(s2.paper!.version)
  })
  it('asks about the mark above the maximum instead of saving', () => {
    const s = demoStateAt(DEMO_STEPS.length)
    expect(s.mode).toBe('marks')
    expect(s.marks.awaiting?.kind).toBe('value')
    expect(s.marks.log).toHaveLength(0)
  })
  it('gets a warning or a question for every marks check', () => {
    for (const c of MARKS_CHECKS) expect(marksCheckReply(c.said).length).toBeGreaterThan(10)
  })
  it('builds a paper or asks one follow-up for each language sample', () => {
    for (const l of LANG_SAMPLES) {
      const s = respond(initialState(), l.said)
      expect(last(s).who).toBe('assistant')
      expect(s.spec.chapters?.length ?? 0).toBeGreaterThan(0)
    }
  })
})

// Keeps JUDGES.md honest: every line in the walkthrough does what the guide says.
describe('JUDGES.md walkthrough', () => {
  const run = (s: ReturnType<typeof initialState>, ...lines: string[]) => lines.reduce((x, l) => respond(x, l), s)
  it('step-by-step set-up shows step 2 waiting for the pattern', () => {
    const s = run(initialState(), 'chapter 5 aur 6 se')
    expect(s.spec.chapters).toEqual([5, 6])
    expect(s.awaiting).toBe('pattern')
  })
  it('runs paper → change → haan → marks → sound-alike → written-total warning', () => {
    let s = run({ ...initialState(), replyPref: 'en' },
      'Class 8 science, chapter 5 aur 6, 2 mcq 2 short 1 numerical, Hindi aur English dono',
      'Q3 ko chapter 6 ka numerical bana do')
    expect(last(s).text).toMatch(/keep (it|this change)\?/i)
    s = run(s, 'haan', 'marks entry', 'Roll 1, Q1 ek, Q2 zero, Q3 do, Q4 dedh, Q5 terah')
    expect(last(s).text).toMatch(/Q5: did you say 3 or 13\?/)
    s = run(s, '3')
    expect(last(s).text).toMatch(/Save\?/)
    s = run(s, 'haan')
    expect(s.marks.log).toHaveLength(1)
    s = run(s, 'ek ek do do teen', 'copy pe 12 likha hai')
    expect(last(s).text).toMatch(/copy says 12, but the questions add up to 9/)
    s = run(s, 'class report')
    expect(last(s).text).toMatch(/1 copy saved, class average/)
  })
})
