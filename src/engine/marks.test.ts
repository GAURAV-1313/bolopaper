import { describe, expect, it } from 'vitest'
import { initialState, respond, type State } from './assistant'
import { copyTotal, entryOf, parseMarks, toCSV, verifyLog } from './marks'
import { numbered } from './paper'

describe('parseMarks', () => {
  it('reads labelled marks with Hinglish numbers', () => {
    expect(parseMarks('Roll 12. Q1 do, Q2 saadhe teen, Q3 zero').items).toEqual([
      { kind: 'roll', roll: 12 }, { kind: 'set', n: 1, v: 2 }, { kind: 'set', n: 2, v: 3.5 }, { kind: 'set', n: 3, v: 0 },
    ])
  })
  it('reads bare marks in order', () => {
    expect(parseMarks('do, dedh, poore, chhoda').items).toEqual([
      { kind: 'set', v: 2 }, { kind: 'set', v: 1.5 }, { kind: 'set', v: 'full' }, { kind: 'set', v: 0, na: true },
    ])
  })
  it('takes the corrected value', () => {
    expect(parseMarks('Q2 teen nahi chaar').items).toEqual([{ kind: 'set', n: 2, v: 4, correction: true }])
  })
  it('does not read the verb "kar do" as 2 marks', () => {
    expect(parseMarks('save kar do')).toEqual({ items: [], cmd: 'save' })
  })
  it('reads Devanagari', () => {
    expect(parseMarks('रोल 3, प्रश्न 1 में दो, प्रश्न 2 में शून्य').items).toEqual([
      { kind: 'roll', roll: 3 }, { kind: 'set', n: 1, v: 2 }, { kind: 'set', n: 2, v: 0 },
    ])
  })
  it('reads the total written on the copy', () => {
    expect(parseMarks('copy pe 15 likha hai').writtenTotal).toBe(15)
  })
})

// Paper: 2 MCQ (1 each), 1 short (2), 1 numerical (3) = 7 marks
const withPaper = () => ['class 8 science chapter 5 and 6, 2 mcq 1 short 1 numerical, english', 'marks entry']
  .reduce<State>((s, l) => respond(s, l), { ...initialState(), replyPref: 'en' })
const say = (s: State, ...lines: string[]) => lines.reduce((x, l) => respond(x, l), s)
const last = (s: State) => s.turns[s.turns.length - 1].text

describe('marks flow', () => {
  it('fills, reads back, saves on yes and moves to the next roll', () => {
    let s = withPaper()
    expect(s.mode).toBe('marks')
    s = say(s, 'Q1 ek, Q2 zero')
    expect(last(s)).toMatch(/Q3–Q4 left/)
    s = say(s, 'dedh, teen')
    expect(last(s)).toMatch(/5.5 out of 7 for .*Save\?/)
    expect(entryOf(s.marks, 1).saved).toBeUndefined()
    s = say(s, 'haan')
    expect(entryOf(s.marks, 1).saved?.total).toBe(5.5)
    expect(s.marks.current).toBe(2)
    expect(s.marks.log).toHaveLength(1)
    expect(verifyLog(s.marks.log)).toBeNull()
  })
  it('asks instead of accepting a mark above the maximum, offering the sound-alike', () => {
    let s = say(withPaper(), 'Q4 terah')
    expect(last(s)).toMatch(/Q4: did you say 3 or 13\? Its maximum is 3/)
    s = say(s, 'haan')
    const q4 = numbered(s.paper!)[3]
    expect(entryOf(s.marks, 1).values[q4.item.uid].v).toBe(3)
  })
  it('flags a mismatch with the total written on the copy', () => {
    const s = say(withPaper(), 'ek ek do teen', 'copy pe 8 likha hai')
    expect(last(s)).toMatch(/copy says 8, but the questions add up to 7/)
  })
  it('confirms a matching written total and offers to save', () => {
    let s = say(withPaper(), 'ek ek do teen', 'copy pe 7 likha hai')
    expect(last(s)).toMatch(/Matches: the copy says 7/)
    expect(s.marks.awaiting).toEqual({ kind: 'save' })
    s = say(s, 'haan')
    expect(entryOf(s.marks, 1).saved?.total).toBe(7)
  })
  it('will not save an incomplete copy, and undo restores', () => {
    let s = say(withPaper(), 'Q1 ek', 'save')
    expect(last(s)).toMatch(/Q2–Q4 still need marks/)
    s = say(s, 'undo')
    expect(copyTotal(entryOf(s.marks, 1))).toBe(0)
  })
  it('rejects a roll that is not in the class', () => {
    const s = say(withPaper(), 'roll 40')
    expect(last(s)).toMatch(/no roll 40/)
  })
  it('exports a CSV with every student', () => {
    const s = say(withPaper(), 'ek ek do teen', 'haan')
    const csv = toCSV(s.marks, s.paper!).split('\n')
    expect(csv).toHaveLength(13)
    expect(csv[1]).toBe('1,Aarav Sharma,1,1,2,3,7,Saved')
  })
  it('answers Hinglish marks in Hindi when left on auto', () => {
    const s = ['class 8 science chapter 5 and 6, 2 mcq 1 short 1 numerical, english', 'marks entry', 'ek ek do teen']
      .reduce<State>((x, l) => respond(x, l), initialState())
    expect(s.replyLang).toBe('hi')
    expect(last(s)).toMatch(/सेव करूँ\?/)
  })
  it('detects a log that was edited afterwards', () => {
    let s = say(withPaper(), 'ek ek do teen', 'haan', 'zero zero do teen', 'haan')
    const log = s.marks.log.map(e => ({ ...e }))
    log[0].total = 99
    expect(verifyLog(log)).toBe(1)
  })
})

describe('class list from a paste or Wispr Flow dictation', () => {
  it('reads names one per line, comma-separated, or with roll numbers', async () => {
    const { parseNames } = await import('./marks')
    expect(parseNames('Aman Gupta\nRiya Sharma\n\nKabir Khan')).toEqual(['Aman Gupta', 'Riya Sharma', 'Kabir Khan'])
    expect(parseNames('Aman Gupta, Riya Sharma, Kabir Khan.')).toEqual(['Aman Gupta', 'Riya Sharma', 'Kabir Khan'])
    expect(parseNames('1. Aman Gupta 2. Riya Sharma 3) Kabir Khan')).toEqual(['Aman Gupta', 'Riya Sharma', 'Kabir Khan'])
    expect(parseNames('roll 1 Aman Gupta, roll 2 Riya Sharma')).toEqual(['Aman Gupta', 'Riya Sharma'])
    expect(parseNames('अमन गुप्ता\nरिया शर्मा')).toEqual(['अमन गुप्ता', 'रिया शर्मा'])
  })
})
