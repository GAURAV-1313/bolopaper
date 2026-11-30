// The voice stage: talk first, read second.
// Before a paper exists it fills the screen: a greeting, Panna in the talk orb, and a few floating
// things to ask for. Once the paper exists it becomes the left column beside the paper.
// Typing and the full conversation are one tap away in the dock, not in the way.
import { useEffect, useRef, useState } from 'react'
import type { State } from '../engine/assistant'
import type { Mic, MicLang } from '../voice/speech'
import { Orb, type Mood, type OrbState } from './Orb'
import { CrossIcon, MicIcon, NotesIcon, SendIcon, StopIcon } from './Icons'

interface Props {
  st: State
  onSend: (text: string, via?: 'voice' | 'flow' | 'typed') => void
  mic: Mic
  micSupported: boolean
  micLang: MicLang
  speaking: boolean
  thinking: string | null
  /** A half-sentence kept while the teacher carries on speaking. */
  held?: string | null
}

/** A floating suggestion: a short label on the pill, the full sentence it says for you. */
interface Pill { icon: string; label: string; say: string }
const pill = (icon: string, label: string, say = label): Pill => ({ icon, label, say })

// With a writer, any class and subject works, so the examples vary. Without one, only the built-in bank exists.
const START_ANY: Pill[] = [
  pill('🔬', 'Class 8 Science', 'Class 8 Science, chapters 5 and 6, 20 marks, Hindi aur English dono'),
  pill('➗', 'Class 5 Maths', 'Class 5 Maths, fractions wala chapter, 5 MCQ aur 3 short, English mein'),
  pill('📖', 'Class 3 English', 'Class 3 English ka paper, chapter 1, 5 MCQ aur 2 short'),
  pill('🗣️', 'कक्षा 6 हिंदी', 'कक्षा 6 हिंदी का पेपर, अध्याय 1, 5 MCQ और 2 लघु'),
]
const START_BANK: Pill[] = [
  pill('📄', 'A 20-mark test', 'Chapters 5 and 6, 20 marks, Hindi aur English dono'),
  pill('✍️', '15 marks on Forces', 'Chapter 5, 15 marks, English'),
  pill('⚡', 'Quick quiz', 'Chapter 6, 5 MCQ aur 2 short, English'),
  pill('🗣️', 'हिंदी में पेपर', 'अध्याय 4 और 6, 5 MCQ, 3 लघु, 1 दीर्घ, हिंदी में'),
]
const EDIT: Pill[] = [
  pill('🔁', 'Q3 badal do'),
  pill('🪶', 'Q2 thoda aasan karo'),
  pill('✅', 'Marks entry'),
]
const MARKS: Pill[] = [pill('🖊️', 'Q1 do, Q2 saadhe teen'), pill('🧮', 'Copy pe 15 likha hai', 'copy pe 15 likha hai'), pill('📊', 'Class report')]
const YES = pill('👍', 'Haan')
const NO = pill('✋', 'Nahi')

/** Set-up progress as four ticks. Shown only between the first sentence and the finished paper. */
function SetupSteps({ st }: { st: State }) {
  const steps = [
    { label: 'Class and subject', done: !!st.spec.classLevel && !!st.spec.subject },
    { label: 'Chapters', done: !!st.spec.chapters?.length },
    { label: 'Pattern', done: !!st.spec.counts },
    { label: 'Language', done: !!st.spec.lang },
    { label: 'Paper', done: false },
  ]
  const cur = steps.findIndex(s => !s.done)
  return (
    <div className="setup" aria-label={`Step ${cur + 1} of 5: ${steps[cur].label}`}>
      <ol>
        {steps.map((s, i) => <li key={s.label} className={s.done ? 'done' : i === cur ? 'cur' : ''}>{s.label}</li>)}
      </ol>
    </div>
  )
}

export function VoiceStage({ st, onSend, mic, micSupported, micLang, speaking, thinking, held }: Props) {
  const fromFlow = useRef(false)
  const [focused, setFocused] = useState(false)
  const [log, setLog] = useState(false)
  const [draft, setDraft] = useState('')
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLOListElement>(null)
  const flowTimer = useRef<number | undefined>(undefined)

  useEffect(() => { if (log) logRef.current?.scrollTo({ top: logRef.current.scrollHeight }) }, [log, st.turns.length])

  const talk = () => (mic.listening ? mic.stop() : mic.start(micLang))

  // Space bar talks, unless you are typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const el = document.activeElement as HTMLElement | null
      if (el && (/^(TEXTAREA|INPUT|SELECT|BUTTON)$/.test(el.tagName) || el.isContentEditable)) return
      if (!micSupported) return
      e.preventDefault()
      talk()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const send = (text: string, via: 'flow' | 'typed' = 'typed') => {
    window.clearTimeout(flowTimer.current)
    const t = text.trim()
    if (!t) return
    onSend(t, via)
    setDraft('')
    fromFlow.current = false
  }
  const tap = (text: string) => onSend(text, 'typed')

  // Wispr Flow types a whole sentence into the focused box at once (a paste, or one big insert).
  // When that happens and nothing changes for a moment, send it, tagged as coming from Flow.
  const onBeforeInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const ie = e.nativeEvent as InputEvent
    if (ie.inputType === 'insertFromPaste' || ie.inputType === 'insertReplacementText' || (ie.inputType === 'insertText' && (ie.data?.length ?? 0) > 8)) fromFlow.current = true
  }
  const onChange = (v: string) => {
    const jump = v.length - draft.length
    setDraft(v)
    window.clearTimeout(flowTimer.current)
    if (jump > 8) { fromFlow.current = true; flowTimer.current = window.setTimeout(() => send(v, 'flow'), 900) }
  }

  const solo = !st.paper
  const started = st.turns.some(t => t.who === 'teacher')
  const fresh = solo && !started
  const ma = st.marks.awaiting
  const askSave = st.mode === 'marks' && ma?.kind === 'save'

  const pills: Pill[] = st.mode === 'marks'
    ? (askSave ? [] : ma?.kind === 'value' ? [pill('🖊️', ma.alt !== undefined ? `${ma.alt}` : '1'), pill('↩️', 'Undo')] : MARKS)
    : st.pending ? [YES, NO, ...(st.pending.diff.kind === 'replace' ? [pill('🔁', 'Iska koi aur do')] : [])]
    : st.awaiting === 'confirmPattern' ? [YES, pill('✏️', '5 MCQ, 2 short, 1 numerical, 1 long', 'Nahi, 5 MCQ, 2 short, 1 numerical, 1 long')]
    : st.awaiting === 'confirmMismatch' ? [YES, pill('✏️', '5 MCQ, 3 short, 1 numerical, 1 long')]
    : st.awaiting === 'lang' ? [pill('🔤', 'English'), pill('🗣️', 'Hindi'), pill('🤝', 'Dono')]
    : st.awaiting === 'classSubject' ? [pill('🔬', 'Class 8 Science'), pill('➗', 'Class 5 Maths'), pill('📖', 'Class 3 English')]
    : st.awaiting === 'chapters' ? [pill('📚', 'Chapter 1'), pill('📚', 'Chapter 1 aur 2')]
    : st.awaiting === 'pattern' ? [pill('📝', '5 MCQ, 3 short, 1 numerical, 1 long'), pill('⚡', '10 MCQ, 5 short')]
    : st.paper ? EDIT : st.canGenerate ? START_ANY : START_BANK

  const lastT = [...st.turns].reverse().find(t => t.who === 'teacher')
  const lastA = st.turns[st.turns.length - 1]?.who === 'assistant' ? st.turns[st.turns.length - 1] : undefined

  const state: OrbState = mic.listening ? 'listening' : mic.busy ? 'hearing' : thinking ? 'thinking' : speaking ? 'speaking' : st.pending || askSave ? 'pen' : 'idle'
  const mood: Mood = lastA?.tone === 'warn' ? 'puzzled' : lastA?.tone === 'done' || fresh ? 'happy' : 'normal'
  const status = !micSupported ? 'Voice needs Chrome here. You can type below.'
    : state === 'listening' ? (held ? 'Go on, I’m listening…' : 'I’m listening… just pause when you’re done')
    : state === 'hearing' ? 'Got it, writing that down…'
    : state === 'thinking' ? (thinking?.startsWith('Writing questions') ? 'Writing your questions…' : 'One moment, thinking…')
    : state === 'speaking' ? 'Speaking. Tap me to cut in'
    : st.pending ? 'Say “haan” to keep it, or “nahi”'
    : askSave ? `Say “haan” to save roll ${st.marks.current}`
    : st.paper ? 'Tap me and tell me what to change'
    : 'Tap me and speak'

  const caption = mic.interim || thinking || (held ? `${held} …` : fresh ? undefined : lastT?.text)
  const renderPills = (list: Pill[]) => (
    <>{list.map(p => (
      <button key={p.label} className="pill" onClick={() => tap(p.say)} lang={/[ऀ-ॿ]/.test(p.label) ? 'hi' : 'en'}>
        {p.label}
      </button>
    ))}</>
  )

  return (
    <aside className={`stage ${solo ? 'solo' : 'split'} ${fresh ? 'fresh' : ''}`} aria-label="Talk to BoloPaper">
      <div className="stage-scroll">
        <div className="stage-inner">
          {fresh && (
            <header className="hello">
              <h1>Namaste <span aria-hidden>🙏</span></h1>
              <p>Kis class aur subject ka test chahiye? Say it in Hindi, Hinglish or English.</p>
            </header>
          )}
          {solo && started && <SetupSteps st={st} />}

          <Orb state={state} mood={mood} onClick={talk} disabled={!micSupported} label={mic.listening ? 'Stop listening' : 'Tap and speak'} />
          <p className={`stage-status ${state}`} role="status"><i aria-hidden />{status}</p>

          {(caption || (lastA && !fresh)) && (
            <div className="captions" aria-live="polite">
              {caption && lastT?.via === 'flow' && !mic.interim && !thinking && !held && <span className="via-flow">via Wispr Flow</span>}
              {caption && <p className={`cap-you ${mic.interim || thinking || held ? 'live' : ''}`} lang={/[ऀ-ॿ]/.test(caption) ? 'hi' : 'en'}><span className="sr-only">You said: </span>{caption}</p>}
              {lastA && !thinking && !fresh && !held && (
                <p className={`cap-reply ${lastA.tone ?? ''}`} lang={lastA.lang === 'hi' ? 'hi' : 'en'}><span className="sr-only">BoloPaper: </span>{lastA.text}</p>
              )}
            </div>
          )}

          {askSave && (
            <div className="confirm-row">
              <button className="btn pen" onClick={() => tap('haan')}>Save copy</button>
              <button className="btn quiet" onClick={() => tap('nahi')}>Not yet</button>
            </div>
          )}
          {mic.error && <p className="mic-err" role="alert">{mic.error}</p>}

          {fresh ? (
            <div className="asks" aria-label="Things you can say">
              {pills.map((p, i) => (
                <button key={p.label} className={`askcard a${i}`} onClick={() => tap(p.say)}>
                  <span className="ask-i" aria-hidden>{p.icon}</span>
                  <span className="ask-t" lang={/[ऀ-ॿ]/.test(p.label) ? 'hi' : 'en'}>{p.label}</span>
                  <span className="ask-s" lang={/[ऀ-ॿ]/.test(p.say) ? 'hi' : 'en'}>“{p.say}”</span>
                </button>
              ))}
            </div>
          ) : pills.length > 0 && <div className="pills">{renderPills(pills)}</div>}
        </div>
      </div>

      {/* The talk bar. The box is always open so Wispr Flow can dictate into it from anywhere. */}
      <div className="talkbar">
        {(() => {
          // How much of this session came in by voice rather than the keyboard.
          const lines = st.turns.filter(t => t.who === 'teacher' && t.via)
          const n = (v: string) => lines.filter(t => t.via === v).length
          const free = lines.length ? Math.round(((n('voice') + n('flow')) / lines.length) * 100) : 0
          return focused || !lines.length
            ? <p className={`flow-hint ${focused ? 'on' : ''}`}><b>Wispr Flow ready.</b> Click the box, hold your Flow key and speak. It sends by itself.</p>
            : <p className="flow-hint meter" aria-label="How you gave instructions this session"><b>{free}% hands-free</b> · {n('voice')} spoken · {n('flow')} via Wispr Flow · {n('typed')} typed</p>
        })()}
        <form className="flowbar" onSubmit={e => { e.preventDefault(); send(draft, fromFlow.current ? 'flow' : 'typed') }}>
          <textarea
            ref={boxRef}
            value={draft}
            rows={1}
            placeholder={st.paper ? 'Dictate with Wispr Flow, or type a change…' : 'Dictate with Wispr Flow, or type what you need…'}
            onBeforeInput={onBeforeInput}
            onChange={e => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft, fromFlow.current ? 'flow' : 'typed') } }}
            aria-label="Dictate with Wispr Flow, or type"
          />
          {draft.trim()
            ? <button className="bar-btn send" type="submit" aria-label="Send"><SendIcon /></button>
            : <button className={`bar-btn mic ${mic.listening ? 'on' : ''}`} type="button" onClick={talk} disabled={!micSupported} aria-label={mic.listening ? 'Stop listening' : 'Speak'}>{mic.listening ? <StopIcon /> : <MicIcon />}</button>}
          <button className={`bar-btn notes ${log ? 'on' : ''}`} type="button" onClick={() => setLog(!log)} aria-pressed={log} aria-label="Show the conversation" title="Conversation"><NotesIcon /></button>
        </form>
      </div>

      {log && (
        <div className="drawer" role="dialog" aria-label="Conversation so far">
          <div className="drawer-head">
            <b>Conversation</b>
            <button className="btn quiet icon-only" onClick={() => setLog(false)} aria-label="Close"><CrossIcon /></button>
          </div>
          <ol className="notes" ref={logRef}>
            {st.turns.map(t => (
              <li key={t.id} className={`note ${t.who} ${t.tone ?? ''}`} lang={t.lang === 'hi' ? 'hi' : 'en'}>
                <span className="sr-only">{t.who === 'teacher' ? 'You said: ' : 'BoloPaper: '}</span>
                {t.via === 'flow' && <span className="via-flow small">Wispr Flow</span>}
                {t.tone === 'warn' && <span className="note-mark" aria-hidden>!</span>}
                {t.text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </aside>
  )
}
