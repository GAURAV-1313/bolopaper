// The margin column: the conversation written down the margin of a ruled notebook page.
// The teacher's words are in blue ink (handwritten); BoloPaper's replies are printed.
import { useEffect, useRef, useState } from 'react'
import type { State } from '../engine/assistant'
import type { MicLang } from '../voice/speech'
import { MicIcon, SendIcon, StopIcon } from './Icons'

interface Props {
  st: State
  onSend: (text: string) => void
  mic: { listening: boolean; interim: string; error: string | null; start: (l: MicLang) => void; stop: () => void }
  micSupported: boolean
  micLang: MicLang
  setMicLang: (l: MicLang) => void
  setPref: (p: State['replyPref']) => void
  speaking: boolean
}

const SETUP = ['Class 8 Science, chapters 5 and 6, 20 marks, Hindi aur English dono', 'कक्षा 8 विज्ञान, अध्याय 4 और 6, 5 MCQ, 3 लघु, 1 दीर्घ, हिंदी में', 'Chapter 5, 5 MCQ, 2 short, 2 numericals, 1 long, English']
const EDIT = ['Q3 ko chapter 6 ka numerical bana do', 'Make Q2 easier', 'Marks entry']
const MARKS = ['Q1 do, Q2 saadhe teen', 'copy pe 15 likha hai', 'Class report']

/** Set-up progress as four ticks (Mobbin 4a, Rox "Step 3 of 3"). Hidden once the paper exists. */
function SetupSteps({ st }: { st: State }) {
  if (st.paper) return null
  const steps = [
    { label: 'Chapters', done: !!st.spec.chapters?.length },
    { label: 'Pattern', done: !!st.spec.counts },
    { label: 'Language', done: !!st.spec.lang },
    { label: 'Paper', done: false },
  ]
  const started = st.turns.some(t => t.who === 'teacher')
  const cur = steps.findIndex(s => !s.done)
  return (
    <div className="setup" aria-label={started ? `Step ${cur + 1} of 4: ${steps[cur].label}` : 'Four steps to a paper'}>
      <span className="setup-h">{started ? `Step ${cur + 1} of 4` : 'Say it all at once, or step by step'}</span>
      <ol>
        {steps.map((s, i) => <li key={s.label} className={s.done ? 'done' : started && i === cur ? 'cur' : ''}>{s.label}</li>)}
      </ol>
    </div>
  )
}

export function Board({ st, onSend, mic, micSupported, micLang, setMicLang, setPref, speaking }: Props) {
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLOListElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const flowTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [st.turns.length, mic.interim])

  const send = (text: string) => {
    window.clearTimeout(flowTimer.current)
    const t = text.trim()
    if (!t) return
    onSend(t)
    setDraft('')
    boxRef.current?.focus()
  }

  // Wispr Flow pastes a whole sentence at once. When a big chunk lands and nothing changes for a moment, send it.
  const onChange = (v: string) => {
    const jump = v.length - draft.length
    setDraft(v)
    window.clearTimeout(flowTimer.current)
    if (jump > 8) flowTimer.current = window.setTimeout(() => send(v), 900)
  }

  const ma = st.marks.awaiting
  const examples = st.mode === 'marks'
    ? (ma?.kind === 'save' ? [] : ma?.kind === 'value' ? [ma.alt !== undefined ? `${ma.alt}` : '1', 'Undo'] : MARKS)
    : st.pending ? (st.pending.diff.kind === 'replace' ? ['Iska koi aur do'] : [])
    : st.awaiting === 'confirmPattern' ? ['Haan', 'Nahi, 5 MCQ, 2 short, 1 numerical, 1 long']
    : st.awaiting === 'confirmMismatch' ? ['Haan', '5 MCQ, 3 short, 1 numerical, 1 long']
    : st.awaiting === 'lang' ? ['English', 'Hindi', 'Dono']
    : st.awaiting === 'chapters' ? ['5 aur 6', 'Chapters 4 to 6']
    : st.awaiting === 'pattern' ? ['5 MCQ, 3 short, 1 numerical, 1 long', '10 MCQ, 5 short']
    : st.paper ? EDIT : SETUP
  const lastWarn = st.turns[st.turns.length - 1]?.tone === 'warn'
  const askSave = st.mode === 'marks' && ma?.kind === 'save'

  return (
    <aside className="margin-col" aria-label="Conversation">
      <SetupSteps st={st} />
      <ol className="notes" ref={listRef} aria-live="polite">
        {st.turns.map(t => (
          <li key={t.id} className={`note ${t.who} ${t.tone ?? ''}`} lang={t.lang === 'hi' ? 'hi' : 'en'}>
            <span className="sr-only">{t.who === 'teacher' ? 'You said: ' : 'BoloPaper: '}</span>
            {t.tone === 'warn' && <span className="note-mark" aria-hidden>!</span>}
            {t.text}
          </li>
        ))}
        {(mic.listening || mic.interim) && <li className="note teacher live">{mic.interim || 'Listening…'}</li>}
      </ol>

      {/* An edit waiting for "haan" is confirmed from the red banner on the paper; a marks copy is confirmed here. */}
      {askSave && (
        <div className="confirm" role="group" aria-label="Copy waiting for your yes">
          <p>Say <b>“haan”</b> to save roll {st.marks.current}, or say a mark to fix it.</p>
          <div className="confirm-btns">
            <button className="btn pen" onClick={() => send('haan')}>Save copy</button>
            <button className="btn quiet" onClick={() => send('nahi')}>Not yet</button>
          </div>
        </div>
      )}

      {examples.length > 0 && (
        <div className="suggest">
          {/* After a line it could not follow, offer what it can do here (Mobbin 3a, Intercom). */}
          <span className="suggest-l">{lastWarn ? 'It understands lines like' : 'Try saying'}</span>
          <div className="chips">
            {examples.map(e => <button key={e} className="chip" onClick={() => send(e)} lang={/[ऀ-ॿ]/.test(e) ? 'hi' : 'en'}>{e}</button>)}
          </div>
        </div>
      )}

      <form className={`composer ${mic.listening ? 'listening' : ''}`} onSubmit={e => { e.preventDefault(); send(draft) }}>
        <textarea
          ref={boxRef}
          value={draft}
          rows={2}
          placeholder={mic.listening ? 'Listening… tap the mic again when you finish' : speaking ? 'Speaking…' : 'Speak with Wispr Flow here, or type'}
          onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft) } }}
          aria-label="Command box"
          autoFocus
        />
        {draft.trim()
          ? <button className="round send" type="submit" aria-label="Send"><SendIcon /></button>
          : <button
              type="button"
              className={`round mic ${mic.listening ? 'on' : ''}`}
              aria-pressed={mic.listening}
              aria-label={mic.listening ? 'Stop listening' : 'Start speaking'}
              onClick={() => (mic.listening ? mic.stop() : mic.start(micLang))}
              disabled={!micSupported}
              title={micSupported ? 'Tap and speak. Tap again when done.' : 'Voice input needs Chrome or Edge'}
            >{mic.listening ? <StopIcon /> : <MicIcon />}</button>}
        <div className="composer-row">
          {/* Language scope lives in the box you speak into (Mobbin 5a Granola, 5c Perplexity). */}
          <label className="scope"><span>I speak</span>
            <select value={micLang} onChange={e => setMicLang(e.target.value as MicLang)}>
              <option value="en-IN">English / Hinglish</option>
              <option value="hi-IN">हिंदी</option>
            </select>
          </label>
          <label className="scope"><span>Replies</span>
            <select value={st.replyPref} onChange={e => setPref(e.target.value as State['replyPref'])}>
              <option value="auto">same as me</option>
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
            </select>
          </label>
        </div>
      </form>
      {mic.error && <div className="mic-err" role="alert">{mic.error}</div>}
    </aside>
  )
}
