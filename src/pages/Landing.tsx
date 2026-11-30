// The page judges and teachers see first. Section order and patterns follow the landing research
// (see RESEARCH-USED.md); the look is BoloPaper's own. Every reply shown here comes from running the real engine.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PaperSheet } from '../components/Paper'
import { DEMO_STEPS, demoStateAt, LANG_SAMPLES, MARKS_CHECKS, marksCheckReply } from '../data/demoScript'
import { initialState, respond, type State } from '../engine/assistant'
import { entryOf, studentName, verifyLog, type LogEntry } from '../engine/marks'
import { numbered, total } from '../engine/paper'
import { BANK } from '../data/bank'
import { BrandMark } from '../components/Icons'
import { Panna } from '../components/Orb'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const openApp = () => { window.location.hash = '#/app' }
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' })

/** Hero: the real engine plays a short conversation; the paper beside it updates (product framed, not a stock photo). */
function LiveDemo() {
  const [step, setStep] = useState(1)
  const [playing, setPlaying] = useState(!reduced())
  const states = useMemo(() => DEMO_STEPS.map((_, i) => ({ auto: demoStateAt(i + 1), en: demoStateAt(i + 1, 'en') })), [])
  useEffect(() => {
    if (!playing) return
    const id = window.setTimeout(() => {
      if (step < DEMO_STEPS.length) setStep(step + 1)
      else setPlaying(false)
    }, 3600)
    return () => window.clearTimeout(id)
  }, [step, playing])

  const wrap = useRef<HTMLDivElement>(null)
  // Keep the red-pen change in view inside the small paper, without moving the page.
  useEffect(() => {
    const w = wrap.current
    if (!w) return
    const el = w.querySelector('.pen-new, .q.touched')
    w.scrollTop = el ? Math.max(0, w.scrollTop + el.getBoundingClientRect().top - w.getBoundingClientRect().top - 90) : 0
  }, [step])

  const { auto: s, en } = states[step - 1]
  // Turn ids are not shared between the two runs; the turn order is.
  const turns = s.turns.map((t, i) => ({ ...t, en: en.turns[i]?.text })).slice(-4)
  const paper = s.pending?.paper ?? s.paper!
  const ms = s.marks

  return (
    <div className="ldemo" aria-label="BoloPaper playing a short conversation">
      <div className="ldemo-notes">
        <ol className="ldemo-turns" aria-live="polite">
          {turns.map(t => (
            <li key={t.id} className={`lturn ${t.who}`} lang={t.lang === 'hi' ? 'hi' : 'en'}>
              {t.text}
              {t.who === 'assistant' && t.lang === 'hi' && t.en && <span className="lturn-en" lang="en">{t.en}</span>}
            </li>
          ))}
        </ol>
      </div>
      <div className="ldemo-desk">
        {s.mode === 'marks' ? (
          <div className="lcopy">
            <div className="lcopy-head"><b>Roll {ms.current}</b> {studentName(ms.current)}</div>
            <ol className="lcells">
              {numbered(s.paper!).map(x => {
                const m = entryOf(ms, ms.current).values[x.item.uid]
                const asking = ms.awaiting?.kind === 'value' && ms.awaiting.uid === x.item.uid
                return <li key={x.item.uid} className={asking ? 'asking' : m ? 'has' : ''}><span>Q{x.n}</span><b>{asking ? '?' : m ? m.v : ''}</b><i>/{x.item.marks}</i></li>
              })}
            </ol>
          </div>
        ) : (
          <div className="mini-wrap" ref={wrap}><div className="mini-sheet"><PaperSheet paper={s.paper!} pending={s.pending} touchedUid={s.lastTouchedUid} showKey={false} /></div></div>
        )}
        {s.mode !== 'marks' && <div className="ldemo-total">{total(paper)} marks · version {s.paper!.version}{s.pending ? ' · change not saved yet' : ''}</div>}
      </div>
      <div className="ldemo-steps">
        <ol>
          {DEMO_STEPS.map((d, i) => (
            <li key={d.label}>
              <button className={i + 1 === step ? 'on' : ''} aria-current={i + 1 === step ? 'step' : undefined} onClick={() => { setPlaying(false); setStep(i + 1) }}>
                <span>{i + 1}</span>{d.label}
              </button>
            </li>
          ))}
        </ol>
        <button className="btn quiet ldemo-play" onClick={() => { if (!playing && step === DEMO_STEPS.length) setStep(1); setPlaying(!playing) }}>
          {playing ? 'Pause' : step === DEMO_STEPS.length ? 'Play again' : 'Play'}
        </button>
      </div>
      <p className="ldemo-cap">{DEMO_STEPS[step - 1].caption}</p>
    </div>
  )
}

/** The real marks record: four copies saved through the engine. "Change a mark" edits one saved entry behind its back. */
function RecordDemo() {
  const base = useMemo(() => {
    let s: State = { ...initialState(), replyPref: 'en' }
    for (const l of [DEMO_STEPS[0].lines[0], 'marks entry', 'ek ek do do teen', 'haan', 'ek zero do dedh teen', 'haan', 'ek ek ek ek do', 'haan', 'zero ek ek do do', 'haan']) s = respond(s, l)
    return s.marks.log
  }, [])
  const [log, setLog] = useState<LogEntry[]>(base)
  const broken = verifyLog(log)
  const tamper = () => setLog(base.map(e => (e.seq === 2 ? { ...e, total: e.total + 2 } : e)))
  return (
    <div className="lrec">
      <ol className="lchain">
        {log.map(e => {
          const bad = broken !== null && e.seq >= broken
          return (
            <li key={e.seq} className={bad ? 'bad' : 'ok'}>
              <span className="lchain-n">#{e.seq}</span>
              <span>Roll {e.roll}: <b>{e.total}</b> / {e.max}</span>
              <code>{e.hash}</code>
              <span className="lchain-s">{bad ? (e.seq === broken ? '⚠ Changed after saving' : '⚠ Chain broken above') : '✓ Intact'}</span>
            </li>
          )
        })}
      </ol>
      <div className="lrec-act">
        <button className="btn quiet" onClick={tamper} disabled={broken !== null}>Change roll 2’s total behind the teacher’s back</button>
        <button className="btn quiet" onClick={() => setLog(base)} disabled={broken === null}>Put it back</button>
        <span role="status">{broken === null ? '✓ Record intact. 4 copies, each saved after a “haan”.' : `⚠ Entry ${broken} no longer matches its fingerprint.`}</span>
      </div>
    </div>
  )
}

export function Landing() {
  const pen = useMemo(() => demoStateAt(2), [])
  const penReply = useMemo(() => { const t = demoStateAt(2, 'en').turns; return t[t.length - 1].text }, [])
  const checks = useMemo(() => MARKS_CHECKS.map(c => ({ ...c, hi: marksCheckReply(c.said), en: marksCheckReply(c.said, 'en') })), [])
  const langs = useMemo(() => LANG_SAMPLES.map(l => {
    const s = respond(initialState(), l.said)
    return { ...l, reply: s.turns[s.turns.length - 1] }
  }), [])
  const [scrolled, setScrolled] = useState(false)
  const penRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Scroll the example to the struck question when it comes into view, on the final layout.
    const w = penRef.current
    if (!w) return
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      const el = w.querySelector('.q.struck')
      if (el) w.scrollTop = el.getBoundingClientRect().top - w.getBoundingClientRect().top + w.scrollTop - 60
      io.disconnect()
    }, { threshold: 0.2 })
    io.observe(w)
    return () => io.disconnect()
  }, [])
  // Sections rise into view once, as you reach them.
  useEffect(() => {
    const els = [...document.querySelectorAll('.landing .reveal')]
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -12% 0px' })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 30)
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <div className="landing">
      <div className="ambient" aria-hidden><i /><i /><i /><i /></div>
      <nav className={`lnav ${scrolled ? 'scrolled' : ''}`} aria-label="Page">
        <a className="brand" href="#/" aria-label="BoloPaper home"><BrandMark /><span>Bolo<b>Paper</b></span></a>
        <span className="lnav-links">
          <button onClick={() => go('how')}>How it works</button>
          <button onClick={() => go('pen')}>Red pen</button>
          <button onClick={() => go('marks')}>Marks</button>
          <button onClick={() => go('photo')}>Photo check</button>
          <button onClick={() => go('flow')}>Wispr Flow</button>
        </span>
        <button className="btn primary" onClick={openApp}>Open the app</button>
      </nav>

      <header className="lhero">
        <div className="lhero-copy">
          <button className="lmascot" onClick={openApp} aria-label="Talk to Panna, BoloPaper's helper">
            <Panna mood="happy" />
            <span className="lbubble" lang="hi">Namaste! Main Panna. Bolo, kaisa test chahiye?</span>
          </button>
          <p className="leyebrow">For school teachers in India. Speak Hindi, Hinglish or English.</p>
          {/* Sans line + italic serif line (Pinterest #8 Beamline; LandingAI) */}
          <h1>Say the test.<br /><em>Print the paper.</em></h1>
          <p className="lhero-p">Tell BoloPaper what test you need, the way you’d tell a colleague: any class, any subject. It makes the paper, changes any question you name in red pen until you say “haan”, then helps you check the copies and write to every parent.</p>
          <div className="lctas">
            <button className="btn primary lg" onClick={openApp}>Make a paper</button>
            <button className="btn quiet lg" onClick={() => go('how')}>See how it works</button>
          </div>
        </div>
        <LiveDemo />
      </header>

      {/* Differentiator sentence (landing research ref 5, Crimson), on a brown-paper notebook cover with a school label. */}
      <section className="lcover reveal" aria-label="What makes BoloPaper different">
        <div className="llabel">
          <span className="llabel-row"><i>Name</i><b>BoloPaper</b></span>
          <p>Most paper generators hand you a PDF and stop. BoloPaper talks it through with you, shows every change in red pen, and changes nothing until you say <em>“haan”</em>.</p>
          <span className="llabel-row"><i>Subject</i><b>Any subject</b><i>Class</i><b>1 to 12</b></span>
        </div>
      </section>

      {/* Boxed numbered steps joined by arrows (Pinterest #16) */}
      <section className="lsec reveal" id="how">
        <h2>From your voice to a printed paper</h2>
        <ol className="lflow">
          <li><span>1</span><b>Say what you need</b><p>“Class 8 science, chapter 5 aur 6, 20 marks, Hindi aur English dono.”</p></li>
          <li><span>2</span><b>Hear it back</b><p>It reads the plan aloud and asks only what is missing.</p></li>
          <li><span>3</span><b>Change by voice</b><p>“Q3 ko chapter 6 ka numerical bana do.” The change shows in red pen.</p></li>
          <li><span>4</span><b>Print</b><p>Question paper with name lines, answer key with step marks.</p></li>
          <li><span>5</span><b>Say the marks</b><p>“Roll 12, Q1 do, Q2 saadhe teen.” It reads back the total before saving.</p></li>
        </ol>
      </section>

      <section className="lsec lsplit reveal" id="pen">
        <div className="lsec-text">
          <h2>Every change waits for your “haan”.</h2>
          <p>Say what to change. The old question is struck through in red and the new one is written under it, with the new total. Say “haan” to keep it, “nahi” to drop it, or “undo” at any time.</p>
          <p className="lquote"><span>You said</span> “{DEMO_STEPS[1].lines[0]}”</p>
          <p className="lquote"><span>BoloPaper said</span> “{penReply}”</p>
        </div>
        <div className="lpen" ref={penRef}><PaperSheet paper={pen.paper!} pending={pen.pending} showKey={false} /></div>
      </section>

      <section className="lsec reveal" id="marks">
        <h2>Marks by voice, checked as you go.</h2>
        <p className="lsec-p">Hold the copy, say the marks. BoloPaper checks each one against the question’s maximum and the total written on the copy, and asks instead of guessing.</p>
        <ol className="lchecks">
          {checks.map(c => (
            <li key={c.said.join()}>
              <div className="lc-said"><span>You say</span>{c.said.map(l => <q key={l}>{l}</q>)}</div>
              <div className="lc-reply"><span>BoloPaper says</span><q lang="hi">{c.hi}</q><small>{c.en}</small></div>
              <p>{c.why}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="lsec lsplit reveal" id="photo">
        <div className="lsec-text">
          <h2>Forty copies on a Sunday night? Snap them.</h2>
          <p>Take a photo of a student’s answer sheet. BoloPaper reads the handwriting, marks each answer against your answer key and step marks, and tells you why it gave each mark.</p>
          <p>Nothing is saved until you agree. Change any mark by saying it, like “Q4 dedh”, then say “haan”. Then send each parent a short note on WhatsApp, with your own remark dictated in.</p>
        </div>
        <div className="lphoto" aria-label="Example: marks suggested from a photo">
          <div className="lphoto-head"><b>Roll 1, Aarav Sharma</b><span>5 / 8 suggested</span></div>
          <ol>
            <li><b>Q1</b><span className="m">1<i>/1</i></span><span>Correct option chosen.</span></li>
            <li><b>Q2</b><span className="m">0<i>/1</i></span><span>Wrong option chosen.</span></li>
            <li><b>Q4</b><span className="m">1<i>/2</i></span><span>Earth’s pull stated, but the force is not named.</span></li>
            <li className="changed"><b>Q4</b><span className="m"><s>1</s> 1.5<i>/2</i></span><span>You said “Q4 dedh”, so it changed.</span></li>
            <li><b>Q5</b><span className="m">2<i>/3</i></span><span>Subtraction correct, direction wrong.</span></li>
          </ol>
          <p className="lphoto-foot">“That makes 5.5 out of 8 for Aarav. Save?”</p>
        </div>
      </section>

      <section className="lsec reveal" id="flow">
        <h2>Built for Wispr Flow.</h2>
        <p className="lsec-p">Teachers already talk all day. With Wispr Flow, anything you can type in BoloPaper you can say instead, in Hindi, Hinglish or English, and every line Flow types is marked “via Wispr Flow”.</p>
        <ol className="lflowuses">
          <li><span>Talk box</span><q>Class 7 maths, fractions wala chapter, 20 marks ka paper</q><p>Always open. Hold your Flow key and speak; it sends by itself when you stop.</p></li>
          <li><span>Class list</span><q>Roll 1 Aman Gupta, roll 2 Riya Sharma, roll 3 Kabir Khan…</q><p>Dictate the whole class in one go. Roll numbers follow the order you say.</p></li>
          <li><span>Note to parents</span><q>Class mein dhyaan deta hai, bas likhne ki speed badhani hai.</q><p>Your own words in every WhatsApp message, without typing on a phone.</p></li>
          <li><span>Any question, with Command Mode</span><q>Make this simpler for class 3</q><p>Highlight a question on the paper and say how to change it. The new words replace it; undo brings the old ones back.</p></li>
          <li><span>Your own questions</span><q>My own questions: 1. What is friction? 2 marks. 2. Define force. 1 mark.</q><p>Dictate a whole list. Each lands in the right section, in red pen, for one “haan”.</p></li>
          <li><span>The paper header</span><q>Half-yearly exam, 12 December</q><p>Click the school name, exam name or date and dictate the change.</p></li>
        </ol>
      </section>

      <section className="lsec lsplit reveal" id="record">
        <div className="lsec-text">
          <h2>A marks record no one can quietly edit.</h2>
          <p>Each saved copy keeps the teacher’s exact words and a fingerprint linked to the copy before it. If anyone changes a saved mark later, the record shows where.</p>
        </div>
        <RecordDemo />
      </section>

      <section className="lsec reveal" id="lang">
        <h2>Speak the way you speak in class.</h2>
        <ol className="llangs">
          {langs.map(l => (
            <li key={l.said}>
              <small>{l.note}</small>
              <q lang={/[ऀ-ॿ]/.test(l.said) ? 'hi' : 'en'}>{l.said}</q>
              <p lang={l.reply.lang}>{l.reply.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="lsec reveal" id="limits">
        <h2>What to know before you trust it</h2>
        <ul className="llimits">
          <li>The hand-written bank covers CBSE Class 8 Science, chapters 4 to 6. For any other class, subject or chapter, the questions are written by AI once and stored. The paper says so, and a teacher should review them before use.</li>
          <li>It can read a photo of an answer sheet and suggest marks with a reason for each. Those are suggestions: you correct any mark by voice, and nothing is saved until you say “haan”.</li>
          <li>Papers and marks stay in the open browser tab. Reloading clears them.</li>
          <li>Voice input uses the browser’s speech service (Chrome or Edge), or Sarvam when a key is set on the server. Typing and Wispr Flow always work.</li>
        </ul>
      </section>

      <section className="lcta reveal">
        <h2>Make your first paper in a minute.</h2>
        <button className="btn primary lg" onClick={openApp}>Make a paper</button>
      </section>

      <footer className="lfoot">
        BoloPaper is a hackathon prototype. Not affiliated with or endorsed by CBSE or NCERT. The class 8-B roster is made up.
      </footer>
    </div>
  )
}
