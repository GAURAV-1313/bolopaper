import { beforeEach, describe, expect, it } from 'vitest'
import { matchOrder, resetBank } from '../data/bank'
import { initialState, respond } from './assistant'
import { parse } from './parse'
import { numbered } from './paper'

beforeEach(() => resetBank())

describe('fill in the blanks and match the following', () => {
  it('reads them in a pattern, in English, Hinglish and Hindi', () => {
    const c = (t: string) => (parse(t, { hasPaper: false }) as { spec: { counts?: object } }).spec.counts
    expect(c('chapter 5, 4 mcq, 3 fill in the blanks, 1 match the following')).toMatchObject({ mcq: 4, fill: 3, match: 1 })
    expect(c('chapter 5, 2 rikt sthan aur 1 milan karo')).toMatchObject({ fill: 2, match: 1 })
    expect(c('चैप्टर 5, 3 रिक्त स्थान और 1 मिलान वाला')).toMatchObject({ fill: 3, match: 1 })
  })

  it('puts them in their own sections, after the MCQs', () => {
    const s = respond(initialState(), 'Class 8 Science, chapter 5 aur 6, 2 MCQ, 2 fill in the blanks, 1 match the following, 1 short, English')
    expect(s.paper).toBeTruthy()
    const list = numbered(s.paper!)
    expect(list.map(x => x.q.type)).toEqual(['mcq', 'mcq', 'fill', 'fill', 'match', 'short'])
    expect(list.map(x => x.section)).toEqual(['A', 'A', 'B', 'B', 'C', 'D'])
    expect(list.find(x => x.q.type === 'match')!.item.marks).toBe(4)
  })

  it('adds one by voice to a paper', () => {
    let s = respond(initialState(), 'Class 8 Science, chapter 5, 2 MCQ, 1 short, English')
    s = respond(s, 'ek match the following jodo')
    expect(s.pending?.diff.after?.[0].q.type).toBe('match')
  })

  it('never prints a match pair straight across', () => {
    for (const id of ['c4-t1', 'c5-t1', 'c6-t1', 'x', 'ai-7-maths-c2-t3']) {
      const order = matchOrder({ id, pairs: [1, 2, 3, 4].map(() => ({ left: { en: '', hi: '' }, right: { en: '', hi: '' } })) } as never)
      expect([...order].sort()).toEqual([0, 1, 2, 3])
      expect(order.some((v, i) => v === i)).toBe(false)
    }
  })
})

describe('Set B', () => {
  it('has the same questions and marks, in another order, with the MCQ answer moved', async () => {
    const { setB, numbered: num, total } = await import('./paper')
    const s = respond(initialState(), 'Class 8 Science, chapter 5 aur 6, 4 MCQ, 2 short, 1 long, English')
    const a = s.paper!, bb = setB(a)
    expect(total(bb)).toBe(total(a))
    expect(bb.meta.set).toBe('B')
    const base = (id: string) => id.replace(/~B$/, '')
    expect(bb.items.map(i => base(i.qid)).sort()).toEqual(a.items.map(i => i.qid).sort())
    expect(num(bb).map(x => x.q.type)).toEqual(num(a).map(x => x.q.type))
    expect(bb.items.map(i => base(i.qid))).not.toEqual(a.items.map(i => i.qid))
    for (const x of num(bb).filter(x => x.q.type === 'mcq')) {
      const orig = num(a).find(y => y.q.id === base(x.q.id))!.q
      expect(x.q.options![x.q.answerIndex!]).toEqual(orig.options![orig.answerIndex!])
      expect(x.q.answerIndex).not.toBe(orig.answerIndex)
    }
  })
})

describe("the teacher's own question", () => {
  const paper = () => respond(initialState(), 'Class 8 Science, chapter 5, 2 MCQ, 1 short, English')

  it('reads it in English, Hinglish and Hindi, with the marks', async () => {
    const { ownQuestion } = await import('./parse')
    expect(ownQuestion('My own question: Why do we slip on a wet floor? 2 marks')).toEqual({ text: 'Why do we slip on a wet floor?', marks: 2 })
    expect(ownQuestion('apna sawaal hai, ek ball ko dhakka dene par kya hota hai, teen marks ka')).toMatchObject({ marks: 3 })
    expect(ownQuestion('मेरा सवाल: घर्षण के दो फायदे लिखिए। 2 अंक')).toEqual({ text: 'घर्षण के दो फायदे लिखिए।', marks: 2 })
    expect(ownQuestion('Q3 ko chapter 6 ka numerical bana do')).toBeNull()
    expect(ownQuestion('mera sawaal')).toBeNull()
  })

  it('adds it in red pen, in the right section, and keeps it on yes', () => {
    let s = respond(paper(), 'My own question: Why do we slip on a wet floor? 2 marks')
    expect(s.pending).toBeTruthy()
    expect(s.turns[s.turns.length - 1].text).toMatch(/added your question as Q\d, a short answer worth 2 marks/)
    s = respond(s, 'haan')
    const own = numbered(s.paper!).find(x => x.q.source === 'teacher')!
    expect(own.q.type).toBe('short')
    expect(own.item.marks).toBe(2)
    expect(own.q.text.en).toBe('Why do we slip on a wet floor?')
  })

  it('a blank makes it a fill in the blank; 5 marks makes it a long answer', async () => {
    const { ownType } = await import('./paper')
    expect(ownType('The unit of force is ________.')).toBe('fill')
    expect(ownType('Explain how a cyclone forms.', 5)).toBe('long')
    expect(ownType('A force of 10 N acts on 2 m². Find the pressure.', 3)).toBe('numerical')
  })

  it('"Set B banao" points to the print menu', () => {
    const s = respond(paper(), 'set B bhi bana do')
    expect(s.turns[s.turns.length - 1].text).toMatch(/Set B is ready in the Print menu|सेट B प्रिंट मेनू में/)
  })
})

describe('grades', () => {
  it('follows the CBSE nine-point bands, with 33% to pass', async () => {
    const { gradeOf } = await import('./marks')
    expect([100, 91, 90, 81, 75, 65, 55, 45, 33, 32, 21, 20, 0].map(p => gradeOf(p, 100))).toEqual(['A1', 'A1', 'A2', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E1', 'E1', 'E2', 'E2'])
    expect(gradeOf(18, 20)).toBe('A2') // 90%
  })
})

describe('board mode', () => {
  it('opens by voice', () => {
    const s = respond(respond(initialState(), 'Class 8 Science, chapter 5, 2 MCQ, 1 short, English'), 'isko board pe dikhao')
    expect(s.showBoard).toBe(true)
  })
})

describe('Wispr Flow on the paper', () => {
  const paper = () => respond(initialState(), 'Class 8 Science, chapter 5, 2 MCQ, 1 short, English')

  it('takes several dictated questions at once, as Flow writes a numbered list', async () => {
    const { ownQuestions } = await import('./parse')
    expect(ownQuestions('My own questions: 1. What is friction? 2 marks. 2. Define force. 1 mark 3. Explain how a cyclone forms. 5 marks')).toEqual([
      { text: 'What is friction?', marks: 2 }, { text: 'Define force.', marks: 1 }, { text: 'Explain how a cyclone forms.', marks: 5 },
    ])
    let s = respond(paper(), 'मेरे सवाल: 1. घर्षण क्या है? 2 अंक 2. बल की परिभाषा लिखिए। 1 अंक')
    expect(s.pending?.diff.after?.length).toBe(2)
    s = respond(s, 'haan')
    expect(numbered(s.paper!).filter(x => x.q.source === 'teacher').length).toBe(2)
  })

  it('rewords a question on the paper, keeps the bank as it was, and undoes', async () => {
    const { rewordOnPaper } = await import('./assistant')
    const { ALL } = await import('../data/bank')
    const s0 = paper()
    const first = numbered(s0.paper!)[0]
    const s1 = rewordOnPaper(s0, first.item.uid, 'en', 'Which of these is the SI unit of force?', 'flow')
    const now = numbered(s1.paper!)[0]
    expect(now.q.text.en).toBe('Which of these is the SI unit of force?')
    expect(now.q.options).toEqual(first.q.options)
    expect(ALL.get(first.q.id)!.text.en).toBe(first.q.text.en)
    expect(s1.turns[s1.turns.length - 1].text).toMatch(/with Wispr Flow/)
    expect(s1.turns.some(t => t.who === 'teacher' && t.via === 'flow')).toBe(true)
    const s2 = respond(s1, 'undo')
    expect(numbered(s2.paper!)[0].q.text.en).toBe(first.q.text.en)
  })
})
