// A broad sweep of how teachers ask, run through the real engine with the server's answers
// simulated: no network, no cost. Each line must reach the right class, subject and chapter.
import { afterEach, describe, expect, it } from 'vitest'
import { loadPack, resetBank, subjectSlug, type Pack, type Question, type QType } from '../data/bank'
import { initialState, respond, resumeFetch, type State } from './assistant'
import { numbered } from './paper'

afterEach(resetBank)

/** What the server would send back for a request: enough questions of every type. */
function fakePack(cls: number, subject: string, chapters: number[], per = 12): Pack {
  const qs: Question[] = []
  for (const ch of chapters) for (const type of ['mcq', 'short', 'numerical', 'long'] as QType[]) for (let i = 1; i <= per; i++) {
    qs.push({ id: `t-${cls}-${subject}-${ch}-${type}${i}`, chapter: ch, type, level: 'medium', verified: false, source: 'ai',
      text: { en: `${subject} c${ch} ${type} ${i}`, hi: `${subject} ${ch} ${i}` }, answer: { en: 'a', hi: 'a' },
      ...(type === 'mcq' ? { options: [1, 2, 3, 4].map(n => ({ en: `${n}`, hi: `${n}` })), answerIndex: 0 } : { steps: [{ text: { en: 's', hi: 's' }, marks: { short: 2, numerical: 3, long: 5 }[type as 'short'] }] }) })
  }
  return { classLevel: cls, subject, subjectLabel: { en: subject, hi: subject }, chapters: chapters.map(n => ({ n, title: { en: `Ch ${n}`, hi: `${n}` } })), questions: qs }
}

/** Say each line in turn; whenever the engine asks for questions, answer like the server would.
 *  `perType` is how many of each type the fake server can write per chapter (it grows with each call). */
function talk(lines: string[], start: State = { ...initialState(), canGenerate: true }, perType = 12) {
  let s = start
  const fetched: string[] = []
  let calls = 0
  for (const l of lines) {
    s = respond(s, l)
    let guard = 0
    while (s.fetch && guard++ < 4) {
      calls++
      fetched.push(`${s.fetch.classLevel}-${s.fetch.subject}-${s.fetch.chapters.join('+')}${s.fetch.fresh ? '-fresh' : ''}`)
      loadPack(fakePack(s.fetch.classLevel, s.fetch.subject, s.fetch.chapters, perType * calls))
      s = resumeFetch(s, true)
    }
  }
  return { s, fetched, last: s.turns[s.turns.length - 1]?.text ?? '' }
}

const PATTERN = '5 MCQ aur 2 short, English'

describe('teachers get the paper they ask for', () => {
  const cases: [string, string[], number, string, number[]][] = [
    ['Sanskrit, Hindi script, class after', ['मुझे बनाना है संस्कृत का पेपर क्लास 9th का', 'chapter 2', PATTERN], 9, 'sanskrit', [2]],
    ['Sanskrit with Devanagari ordinal', ['कक्षा नौवीं संस्कृत का पेपर, अध्याय 1', PATTERN], 9, 'sanskrit', [1]],
    ['Class 3 English, Hindi words', ['मुझे क्लास 3 का इंग्लिश का पेपर बनाना है', 'chapter 1', PATTERN], 3, 'english', [1]],
    ['English ordinal before class', ['5th class maths ka test chahiye, chapter 3', PATTERN], 5, 'maths', [3]],
    ['Hinglish ordinal', ['chauthi class ka hindi ka paper, chapter 2', PATTERN], 4, 'hindi', [2]],
    ['EVS', ['class 2 EVS paper, chapter 4', PATTERN], 2, 'evs', [4]],
    ['Computer', ['Class 6 computer ka test, chapter 1', PATTERN], 6, 'computer-science', [1]],
    ['Physics class 11', ['class 11 physics chapter 2 ka paper', '5 MCQ, 2 short, 1 numerical, 1 long, English'], 11, 'physics', [2]],
    ['Social science', ['class 7 social science chapter 3', PATTERN], 7, 'social-science', [3]],
    ['Class asked after subject', ['geography ka paper chahiye', 'class 8', 'chapter 1', PATTERN], 8, 'geography', [1]],
    ['Subject asked after class', ['class 10 ka paper', 'Sanskrit', 'chapter 1', PATTERN], 10, 'sanskrit', [1]],
    ['Both asked, short answer', ['ek test banana hai', '3 English', 'chapter 1', PATTERN], 3, 'english', [1]],
    ['Built-in science still works', ['Class 8 Science, chapter 5, 5 MCQ aur 2 short, English'], 8, 'science', [5]],
  ]
  for (const [name, lines, cls, subj, chs] of cases) {
    it(name, () => {
      const { s, last } = talk(lines)
      expect(s.paper, `no paper; last reply: ${last}`).toBeTruthy()
      expect(s.paper!.meta.classLevel).toBe(cls)
      expect(subjectSlug(s.paper!.meta.subject)).toBe(subj)
      expect(s.paper!.meta.chapters).toEqual(chs)
    })
  }

  it('switching subject mid-setup drops the old subject\'s chapters and pattern', () => {
    const { s } = talk(['class 2 English, chapter 1, 10 MCQ', 'nahi, class 9 sanskrit ka paper', 'chapter 3', PATTERN])
    expect(s.paper!.meta).toMatchObject({ classLevel: 9, subject: 'sanskrit', chapters: [3] })
  })

  it('naming a new class and subject while a paper is open starts that paper', () => {
    const first = talk(['class 2 English, chapter 1, ' + PATTERN]).s
    const { s } = talk(['class 9 sanskrit ka paper banao, chapter 1', PATTERN], first)
    expect(s.paper!.meta).toMatchObject({ classLevel: 9, subject: 'sanskrit' })
  })

  it('"new paper" keeps the ability to write questions', () => {
    const first = talk(['class 2 English, chapter 1, ' + PATTERN]).s
    const { s, last } = talk(['new paper', 'class 9 sanskrit, chapter 2', PATTERN], first)
    expect(last).not.toMatch(/only have|केवल/)
    expect(s.paper!.meta).toMatchObject({ classLevel: 9, subject: 'sanskrit', chapters: [2] })
  })

  it('"naye likho" asks the server for a fresh set', () => {
    const { fetched } = talk(['class 4 hindi chapter 1, naye sawal likho, bank se nahi', PATTERN])
    expect(fetched.some(f => f.endsWith('-fresh'))).toBe(true)
  })

  it('never claims "only Class X" while writing is allowed', () => {
    for (const lines of [['class 9 sanskrit'], ['मुझे बनाना है संस्कृत का पेपर क्लास 9th का'], ['class 12 chemistry chapter 1']]) {
      const { s } = talk(lines)
      for (const t of s.turns) expect(t.text).not.toMatch(/only have|केवल .* है, वही/)
    }
  })

  it('writes more instead of saying the bank has only a few', () => {
    // the fake server writes 12 per type on the first call and 24 on the second
    const { s, fetched, last } = talk(['class 5 maths, chapter 1, 20 MCQ, English'])
    expect(fetched.length).toBe(2)
    expect(s.paper, last).toBeTruthy()
    expect(numbered(s.paper!).length).toBe(20)
    for (const t of s.turns) expect(t.text).not.toMatch(/bank has only|please lower|कृपया संख्या कम करें/i)
  })

  it('if it still cannot get enough after two tries, it builds with what it has and says so', () => {
    const { s } = talk(['class 5 maths, chapter 1, 30 MCQ, English'], undefined, 5)
    expect(s.paper).toBeTruthy()
    expect(s.turns.some(t => /could only get/.test(t.text))).toBe(true)
  })

  it('an edit that runs out of questions writes more and then makes the change', () => {
    const first = talk(['class 5 maths, chapter 1, 3 MCQ, English'], undefined, 3).s
    expect(numbered(first.paper!).length).toBe(3)
    const { s, fetched } = talk(['do aur MCQ add karo'], { ...first, confirmEdits: false }, 6)
    expect(fetched.some(f => f.endsWith('-fresh'))).toBe(true)
    expect(numbered(s.paper!).length).toBe(5)
  })

  it('never asks the same question twice in a row: an off-format answer gets a sensible default', () => {
    const { s } = talk(['class 5 maths, chapter 2', 'pata nahi yaar', 'hmm', 'English'])
    expect(s.paper, s.turns.map(t => t.text).join(' | ')).toBeTruthy()
    const asks = s.turns.filter(t => t.who === 'assistant').map(t => t.text)
    for (let i = 1; i < asks.length; i++) expect(asks[i]).not.toBe(asks[i - 1])
  })

  it('"aap hi decide karo" fills in what is missing and builds the paper', () => {
    const { s, last } = talk(['class 6 science, chapter 3', 'aap hi decide karo'])
    expect(s.paper, last).toBeTruthy()
    expect(s.turns.some(t => /I'll go with|रख देता हूँ/.test(t.text))).toBe(true)
  })

  it('replies sound like a person, not a form', () => {
    const { s } = talk(['ek test banana hai', 'class 7 maths', 'chapter 1', '5 MCQ aur 2 short', 'English'])
    for (const t of s.turns.filter(x => x.who === 'assistant')) {
      expect(t.text).not.toMatch(/Say the numbers|Please lower|बोलें।$/)
    }
    expect(s.paper).toBeTruthy()
  })
})
