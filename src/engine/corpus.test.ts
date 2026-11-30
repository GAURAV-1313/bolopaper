// A bank that grows: another class or subject is fetched once, loaded, and used by the same engine.
import { afterEach, describe, expect, it } from 'vitest'
import { BANK, BOOK, loadPack, resetBank, subjectSlug, type Pack, type Question } from '../data/bank'
import { initialState, respond, resumeFetch } from './assistant'
import { numbered, total } from './paper'

const mk = (i: number, type: Question['type']): Question => ({
  id: `ai-7-maths-c2-${type[0]}${i}`, chapter: 2, type, level: 'medium', source: 'ai', verified: false,
  text: { en: `Maths question ${type} ${i} about fractions`, hi: `भिन्न पर गणित प्रश्न ${i}` },
  answer: { en: 'answer', hi: 'उत्तर' },
  ...(type === 'mcq' ? { options: [1, 2, 3, 4].map(n => ({ en: `${n}`, hi: `${n}` })), answerIndex: 0 } : { steps: [{ text: { en: 'a', hi: 'अ' }, marks: type === 'short' ? 2 : type === 'numerical' ? 3 : 5 }] }),
})
const MATHS: Pack = {
  classLevel: 7, subject: 'maths', subjectLabel: { en: 'Mathematics', hi: 'गणित' },
  chapters: [{ n: 2, title: { en: 'Fractions and Decimals', hi: 'भिन्न एवं दशमलव' } }],
  questions: [...[1, 2, 3, 4, 5].map(i => mk(i, 'mcq')), ...[1, 2, 3].map(i => mk(i, 'short')), mk(1, 'numerical'), mk(1, 'long')],
}

afterEach(resetBank)

describe('a bank that grows', () => {
  it('treats spellings of a subject as one subject', () => {
    expect(subjectSlug('Mathematics')).toBe('maths')
    expect(subjectSlug('ganit')).toBe('maths')
    expect(subjectSlug('Social Science')).toBe('social-science')
  })

  it('without a writer, says what it has and uses that', () => {
    const s = respond(initialState(), 'Class 7 maths, chapter 5, 5 MCQ, 2 short, English')
    expect(s.fetch).toBeUndefined()
    expect(s.paper?.meta.subject).toBe('science')
    expect(s.turns[s.turns.length - 1].text).toMatch(/using Class 8 Science/)
  })

  it('with a writer, asks for the pack, then builds the paper from it', () => {
    const s1 = respond({ ...initialState(), canGenerate: true }, 'Class 7 maths, chapter 2, 5 MCQ, 2 short, English')
    expect(s1.fetch).toMatchObject({ classLevel: 7, subject: 'maths', chapters: [2] })
    expect(s1.paper).toBeUndefined()
    loadPack(MATHS) // what the app does when the server answers
    const s2 = resumeFetch(s1, true)
    expect(s2.fetch).toBeUndefined()
    expect(s2.paper?.meta).toMatchObject({ classLevel: 7, subject: 'maths' })
    expect(numbered(s2.paper!).length).toBe(7)
    expect(total(s2.paper!)).toBe(9)
    expect(numbered(s2.paper!).every(x => x.q.source === 'ai')).toBe(true)
    expect(BOOK.subject.en).toBe('Mathematics')
  })

  it('falls back to the bank it has when writing fails, and does not loop', () => {
    const s1 = respond({ ...initialState(), canGenerate: true }, 'Class 7 maths, chapter 5, 5 MCQ, 2 short, English')
    const s2 = resumeFetch(s1, false)
    expect(s2.fetch).toBeUndefined()
    expect(s2.paper?.meta.subject).toBe('science')
  })

  it('asks for more when a chapter has too few of a type, once', () => {
    const s1 = respond({ ...initialState(), canGenerate: true }, 'Class 8 Science, chapter 5, 12 long, English')
    expect(s1.fetch).toMatchObject({ classLevel: 8, subject: 'science', chapters: [5] })
    const s2 = resumeFetch(s1, true) // nothing new arrived: it tries once more, for a fresh set
    expect(s2.fetch).toMatchObject({ fresh: true })
    const s3 = resumeFetch(s2, true) // still nothing: build with what exists and say so
    expect(s3.fetch).toBeUndefined()
    expect(s3.paper).toBeTruthy()
    expect(s3.turns.some(t => /could only get/.test(t.text))).toBe(true)
    expect(BANK.length).toBe(49) // 40 written questions plus 6 fill in the blanks and 3 match the following
  })

  it('reads English and Hindi as the subject, not only as the paper language', () => {
    const ask = (t: string) => respond({ ...initialState(), canGenerate: true }, t).spec
    expect(ask('class 3 English ka paper banao')).toMatchObject({ classLevel: 3, subject: 'english', lang: 'en' })
    expect(ask('मुझे क्लास तीन का अंग्रेजी का पेपर चाहिए')).toMatchObject({ classLevel: 3, subject: 'english' })
    expect(ask('कक्षा 5 हिंदी का पेपर')).toMatchObject({ classLevel: 5, subject: 'hindi', lang: 'hi' })
    expect(ask('class 4 hindi ka test, english mein')).toMatchObject({ subject: 'hindi', lang: 'en' })
    // still a language when it follows a real subject or says "dono" / "mein"
    expect(ask('Class 8 Science, chapters 5 and 6, 20 marks, Hindi aur English dono')).toMatchObject({ subject: 'science', lang: 'bi' })
    expect(ask('Class 7 maths, chapter 2, 4 MCQ, hindi mein')).toMatchObject({ subject: 'maths', lang: 'hi' })
    expect(ask('Chapter 5, 5 MCQ aur 2 short, English').subject).toBeUndefined()
  })

  it('asks for the class and subject instead of assuming Class 8 Science', () => {
    const on = { ...initialState(), canGenerate: true }
    expect(respond(on, 'ek chhota sa test banana hai').spec.counts).toBeUndefined()
    expect(respond(on, 'मुझे एक छोटा सा टेस्ट चाहिए').spec.counts).toBeUndefined()
    const s1 = respond(on, 'ek test banana hai, 20 marks ka')
    expect(s1.awaiting).toBe('classSubject')
    expect(s1.paper).toBeUndefined()
    const s2 = respond(s1, '3 English')
    expect(s2.spec).toMatchObject({ classLevel: 3, subject: 'english', totalMarks: 20 })
    expect(s2.awaiting).toBe('chapters')
    const s3 = respond(respond(on, 'maths ka paper chahiye'), 'class 5')
    expect(s3.spec).toMatchObject({ classLevel: 5, subject: 'maths' })
    // a bare "English" after "which subject?" is the subject
    const s4 = respond(respond(on, 'class 4 ka paper'), 'English')
    expect(s4.spec).toMatchObject({ classLevel: 4, subject: 'english' })
  })
})
