import { describe, expect, it } from 'vitest'
import { normalize, parseNumberAt, tokens } from './normalize'
import { parse } from './parse'
import { initialState, respond, type State } from './assistant'
import { numbered, total } from './paper'

const num = (s: string) => parseNumberAt(tokens(normalize(s)), 0)?.value

describe('numbers', () => {
  it('reads Hinglish and Hindi numbers', () => {
    expect(num('teen')).toBe(3)
    expect(num('saadhe teen')).toBe(3.5)
    expect(num('dedh')).toBe(1.5)
    expect(num('dhai')).toBe(2.5)
    expect(num('तीन')).toBe(3)
    expect(num('४')).toBe(4)
    expect(num('twenty five')).toBe(25)
  })
})

describe('parse while setting up', () => {
  const p = (s: string) => parse(s, { hasPaper: false })
  it('reads "se" as "from" when a count follows, not as a chapter range', () => {
    const it = p('Chapter 5 aur 6 se, 10 MCQ aur 2 numerical')
    expect(it.kind === 'spec' && it.spec.chapters).toEqual([5, 6])
    expect(it.kind === 'spec' && it.spec.counts).toMatchObject({ mcq: 10, numerical: 2 })
    const r = p('chapter 4 se 6 tak, 5 mcq')
    expect(r.kind === 'spec' && r.spec.chapters).toEqual([4, 5, 6])
  })
  it('reads a full request', () => {
    const it = p('Class 8 science, chapter 5 aur 6, 20 marks, 5 MCQ, 3 short, 1 numerical, 1 long, Hindi mein')
    expect(it.kind).toBe('spec')
    if (it.kind !== 'spec') return
    expect(it.spec.classLevel).toBe(8)
    expect(it.spec.chapters).toEqual([5, 6])
    expect(it.spec.totalMarks).toBe(20)
    expect(it.spec.counts).toEqual({ mcq: 5, short: 3, numerical: 1, long: 1 })
    expect(it.spec.lang).toBe('hi')
  })
  it('reads chapter ranges', () => {
    const it = p('chapters 4 to 6')
    expect(it.kind === 'spec' && it.spec.chapters).toEqual([4, 5, 6])
  })
  it('reads Devanagari', () => {
    const it = p('कक्षा 8 विज्ञान, अध्याय 5 और 6, पाँच MCQ, दो लघु')
    expect(it.kind).toBe('spec')
    if (it.kind !== 'spec') return
    expect(it.spec.chapters).toEqual([5, 6])
    expect(it.spec.counts).toEqual({ mcq: 5, short: 2 })
  })
  it('reads bilingual', () => {
    const it = p('dono mein')
    expect(it).toEqual({ kind: 'lang', lang: 'bi' })
  })
})

describe('parse while editing', () => {
  it('replace with type and chapter', () => {
    expect(parse('replace Q3 with a numerical from chapter 6')).toEqual({ kind: 'replace', ref: { n: 3 }, type: 'numerical', chapter: 6, levelShift: undefined })
    expect(parse('Q3 ko chapter 6 ka numerical bana do')).toMatchObject({ kind: 'replace', ref: { n: 3 }, type: 'numerical', chapter: 6 })
    expect(parse('teesra sawaal badlo')).toMatchObject({ kind: 'replace', ref: { n: 3 } })
    expect(parse('प्रश्न 3 को अध्याय 6 का संख्यात्मक बना दो')).toMatchObject({ kind: 'replace', ref: { n: 3 }, type: 'numerical', chapter: 6 })
  })
  it('easier / harder', () => {
    expect(parse('Q2 thoda aasaan karo')).toMatchObject({ kind: 'replace', ref: { n: 2 }, levelShift: -1 })
    expect(parse('make question 4 harder')).toMatchObject({ kind: 'replace', ref: { n: 4 }, levelShift: 1 })
  })
  it('remove, marks, add, swap, read', () => {
    expect(parse('Q5 hatao')).toEqual({ kind: 'remove', ref: { n: 5 } })
    expect(parse('delete the last question')).toEqual({ kind: 'remove', ref: { last: true } })
    expect(parse('Q4 ke marks 3 kar do')).toEqual({ kind: 'setMarks', ref: { n: 4 }, marks: 3 })
    expect(parse('make Q4 three marks')).toEqual({ kind: 'setMarks', ref: { n: 4 }, marks: 3 })
    expect(parse('ek aur MCQ jodo chapter 5 se')).toEqual({ kind: 'add', type: 'mcq', count: 1, chapter: 5 })
    expect(parse('add 2 short questions')).toEqual({ kind: 'add', type: 'short', count: 2, chapter: undefined })
    expect(parse('swap Q1 and Q2')).toEqual({ kind: 'swap', a: { n: 1 }, b: { n: 2 } })
    expect(parse('Q3 padho')).toEqual({ kind: 'read', ref: { n: 3 } })
    expect(parse('section B ka doosra sawaal hatao')).toEqual({ kind: 'remove', ref: { section: 'B', sectionIndex: 2 } })
  })
  it('short answers', () => {
    expect(parse('haan')).toEqual({ kind: 'confirm' })
    expect(parse('हाँ')).toEqual({ kind: 'confirm' })
    expect(parse('theek hai')).toEqual({ kind: 'confirm' })
    expect(parse('nahi')).toEqual({ kind: 'reject' })
    expect(parse('undo')).toEqual({ kind: 'undo' })
    expect(parse('wapas karo')).toEqual({ kind: 'undo' })
    expect(parse('kya badla')).toEqual({ kind: 'whatChanged' })
  })
})

const run = (...lines: string[]) => lines.reduce<State>((s, l) => respond(s, l), initialState())
const last = (s: State) => s.turns[s.turns.length - 1].text

describe('conversation', () => {
  it('asks for missing pieces one at a time, then builds', () => {
    let s = run('Class 8 science paper banao')
    expect(s.awaiting).toBe('chapters')
    s = respond(s, '5 aur 6')
    expect(s.awaiting).toBe('pattern')
    s = respond(s, '5 MCQ, 3 short, 1 numerical, 1 long')
    expect(s.awaiting).toBe('lang')
    s = respond(s, 'English')
    expect(s.paper).toBeDefined()
    expect(total(s.paper!)).toBe(5 + 6 + 3 + 5)
    expect(numbered(s.paper!).map(x => x.section)).toEqual(['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'C', 'D'])
  })
  it('suggests a pattern from total marks', () => {
    const s = run('class 8 science chapters 5 and 6, 20 marks, English')
    expect(s.awaiting).toBe('confirmPattern')
    const s2 = respond(s, 'yes')
    expect(total(s2.paper!)).toBe(20)
  })
  it('warns when the pattern does not match the total', () => {
    const s = run('class 8 science chapter 5, 20 marks, 5 mcq 3 short, english')
    expect(s.awaiting).toBe('confirmMismatch')
    expect(last(s)).toMatch(/11 marks, not 20/)
  })
  it('stages an edit, keeps it on yes, and undo restores', () => {
    let s = run('class 8 science chapter 5 and 6, 3 mcq 2 short 1 long, english')
    const before = total(s.paper!)
    s = respond(s, 'replace Q2 with a numerical from chapter 6')
    expect(s.pending).toBeDefined()
    expect(total(s.paper!)).toBe(before) // not applied yet
    s = respond(s, 'haan')
    expect(s.pending).toBeUndefined()
    const after = numbered(s.paper!)
    expect(after.some(x => x.q.type === 'numerical' && x.q.chapter === 6)).toBe(true)
    expect(total(s.paper!)).toBe(before - 1 + 3)
    s = respond(s, 'undo')
    expect(total(s.paper!)).toBe(before)
  })
  it('refuses a question number that does not exist', () => {
    let s = run('class 8 science chapter 5, 2 mcq, english')
    s = respond(s, 'remove Q9')
    expect(last(s)).toMatch(/no Q9/i)
  })
  it('never offers a chapter 4 numerical, because the pack has none', () => {
    let s = run('class 8 science chapter 4 and 5, 2 mcq 1 short, english')
    s = respond(s, 'replace Q1 with a numerical from chapter 4')
    expect(last(s)).toMatch(/run out of numericals for chapter 4/)
  })
  it('answers in Hindi when spoken to in Hinglish', () => {
    let s = run('class 8 science chapter 5, 2 mcq, english')
    s = respond(s, 'Q1 ko thoda aasaan karo')
    expect(s.replyLang).toBe('hi')
  })
})

describe('adding several at once', () => {
  it('reads the count before "aur" / "more"', () => {
    const p = (t: string) => parse(t, { hasPaper: true })
    expect(p('do aur MCQ add karo')).toMatchObject({ kind: 'add', type: 'mcq', count: 2 })
    expect(p('2 aur MCQ add karo')).toMatchObject({ kind: 'add', count: 2 })
    expect(p('add two more MCQs')).toMatchObject({ kind: 'add', count: 2 })
    expect(p('teen aur short jodo')).toMatchObject({ kind: 'add', type: 'short', count: 3 })
    expect(p('ek aur MCQ jodo')).toMatchObject({ kind: 'add', count: 1 })
    expect(p('add 2 short questions')).toMatchObject({ kind: 'add', type: 'short', count: 2 })
  })
})
