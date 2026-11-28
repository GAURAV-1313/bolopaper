// What the landing page plays. Every reply on the landing is produced by running these lines through the real
// engine in the browser, so the page can only show what the app actually does. demo.test.ts keeps them working.
import { initialState, respond, type State } from '../engine/assistant'

export interface DemoStep { label: string; lines: string[]; caption: string }

export const DEMO_STEPS: DemoStep[] = [
  {
    label: 'Ask',
    lines: ['Class 8 science, chapter 5 aur 6, 2 mcq 2 short 1 numerical, Hindi aur English dono'],
    caption: 'One sentence in Hinglish. The paper is built from the question bank and read back.',
  },
  {
    label: 'Change',
    lines: ['Q3 ko chapter 6 ka numerical bana do'],
    caption: 'The change appears in red pen. Nothing is saved yet.',
  },
  {
    label: 'Haan',
    lines: ['haan'],
    caption: 'Saved on “haan”. The paper is renumbered and the total is added by code.',
  },
  {
    label: 'Marks',
    lines: ['marks entry', 'Roll 1, Q1 ek, Q2 zero, Q3 do, Q4 dedh, Q5 terah'],
    caption: 'Marks by voice. 13 is above the maximum, so it asks instead of saving.',
  },
]

/** State after the first `upto` steps (0 = before anything is said). `pref` pins the reply language. */
export function demoStateAt(upto: number, pref: State['replyPref'] = 'auto'): State {
  let s: State = { ...initialState(), replyPref: pref }
  for (const step of DEMO_STEPS.slice(0, upto)) for (const l of step.lines) s = respond(s, l)
  return s
}

/** Utterances for the "marks are checked" section, each run on a fresh paper, in both reply languages. */
export const MARKS_CHECKS: { said: string[]; why: string }[] = [
  { said: ['Q5 terah'], why: 'Above the question’s maximum. It offers the sound-alike instead of saving.' },
  { said: ['ek ek do do teen', 'copy pe 12 likha hai'], why: 'The total written on the copy does not match the questions.' },
  { said: ['Q1 ek', 'save kar do'], why: 'A copy with blank questions cannot be saved.' },
]

export function marksCheckReply(said: string[], pref: State['replyPref'] = 'auto'): string {
  let s: State = { ...initialState(), replyPref: pref }
  s = respond(s, DEMO_STEPS[0].lines[0])
  s = respond(s, 'marks entry')
  for (const l of said) s = respond(s, l)
  return s.turns[s.turns.length - 1].text
}

export const LANG_SAMPLES: { said: string; note: string }[] = [
  { said: 'Chapter 5 aur 6 se, 10 MCQ aur 2 numerical, ek ghante ka paper', note: 'Hinglish, Latin script' },
  { said: 'कक्षा 8 विज्ञान, अध्याय 4 और 6, 5 MCQ, 3 लघु, 1 दीर्घ, हिंदी में', note: 'Hindi, Devanagari' },
  { said: 'Chapter 5, 5 MCQ, 2 short, 2 numericals, 1 long, English', note: 'English' },
]
