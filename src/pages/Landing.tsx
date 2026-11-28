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
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 30)
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <div className="landing">
      <nav className={`lnav ${scrolled ? 'scrolled' : ''}`} aria-label="Page">
        <a className="brand" href="#/" aria-label="BoloPaper home"><BrandMark /><span>Bolo<b>Paper</b></span></a>
        <span className="lnav-links">
          <button onClick={() => go('how')}>How it works</button>
          <button onClick={() => go('pen')}>Red pen</button>
          <button onClick={() => go('marks')}>Marks</button>
          <button onClick={() => go('record')}>Record</button>
        </span>
        <button className="btn primary" onClick={openApp}>Open the app</button>
      </nav>

      <header className="lhero">
        <div className="lhero-copy">
          <p className="leyebrow">For school teachers in India. Speak Hindi, Hinglish or English.</p>
          {/* Sans line + italic serif line (Pinterest #8 Beamline; LandingAI) */}
          <h1>Say the test.<br /><em>Print the paper.</em></h1>
          <p className="lhero-p">Tell BoloPaper the class, chapters and pattern. It builds the paper, reads it back, and changes any question you name, in red pen, until you say “haan”. Then say the marks while you hold the copies.</p>
          <div className="lctas">
            <button className="btn primary lg" onClick={openApp}>Make a paper</button>
            <button className="btn quiet lg" onClick={() => go('how')}>See how it works</button>
          </div>
          {/* Stat row directly under the CTA (landing research ref 7, Aequa). Only numbers that are true of this build. */}
          <dl className="lstats">
            <div><dt>{BANK.length}</dt><dd>bilingual questions in the demo bank</dd></div>
            <div><dt>3</dt><dd>ways to speak: Hindi, Hinglish, English</dd></div>
            <div><dt>0</dt><dd>edits or marks saved without your yes</dd></div>
            <div><dt>₹0</dt><dd>to try: no sign-up, no keys</dd></div>
          </dl>
        </div>
        <LiveDemo />
      </header>

      {/* Differentiator sentence (landing research ref 5, Crimson), on a brown-paper notebook cover with a school label. */}
      <section className="lcover" aria-label="What makes BoloPaper different">
        <div className="llabel">
          <span className="llabel-row"><i>Name</i><b>BoloPaper</b></span>
          <p>Most paper generators hand you a PDF and stop. BoloPaper talks it through with you, shows every change in red pen, and changes nothing until you say <em>“haan”</em>.</p>
          <span className="llabel-row"><i>Subject</i><b>Science, Class 8</b><i>Section</i><b>B</b></span>
        </div>
      </section>

      {/* Boxed numbered steps joined by arrows (Pinterest #16) */}
      <section className="lsec" id="how">
        <h2>From your voice to a printed paper</h2>
        <ol className="lflow">
          <li><span>01</span><b>Say what you need</b><p>“Class 8 science, chapter 5 aur 6, 20 marks, Hindi aur English dono.”</p></li>
          <li><span>02</span><b>Hear it back</b><p>It reads the plan aloud and asks only what is missing.</p></li>
          <li><span>03</span><b>Change by voice</b><p>“Q3 ko chapter 6 ka numerical bana do.” The change shows in red pen.</p></li>
          <li><span>04</span><b>Print</b><p>Question paper with name lines, answer key with step marks.</p></li>
          <li><span>05</span><b>Say the marks</b><p>“Roll 12, Q1 do, Q2 saadhe teen.” It reads back the total before saving.</p></li>
        </ol>
      </section>

      <section className="lsec lsplit" id="pen">
        <div className="lsec-text">
          <h2>Every change waits for your “haan”.</h2>
          <p>Say what to change. The old question is struck through in red and the new one is written under it, with the new total. Say “haan” to keep it, “nahi” to drop it, or “undo” at any time.</p>
          <p className="lquote"><span>You said</span> “{DEMO_STEPS[1].lines[0]}”</p>
          <p className="lquote"><span>BoloPaper said</span> “{penReply}”</p>
        </div>
        <div className="lpen" ref={penRef}><PaperSheet paper={pen.paper!} pending={pen.pending} showKey={false} /></div>
      </section>

      <section className="lsec" id="marks">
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

      <section className="lsec lsplit" id="record">
        <div className="lsec-text">
          <h2>A marks record no one can quietly edit.</h2>
          <p>Each saved copy keeps the teacher’s exact words and a fingerprint linked to the copy before it. If anyone changes a saved mark later, the record shows where.</p>
        </div>
        <RecordDemo />
      </section>

      <section className="lsec" id="lang">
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

      <section className="lsec" id="limits">
        <h2>What this demo does not do yet</h2>
        <ul className="llimits">
          <li>The question bank covers CBSE Class 8 Science, chapters 4 to 6. It was written for this demo and still needs a teacher’s review.</li>
          <li>It does not read handwriting. You say the marks; it checks and records them.</li>
          <li>Voice input uses the browser’s speech service (Chrome or Edge), or Sarvam when a key is set on the server. Typing and Wispr Flow always work.</li>
        </ul>
      </section>

      <section className="lcta">
        <h2>Make your first paper in a minute.</h2>
        <button className="btn primary lg" onClick={openApp}>Make a paper</button>
      </section>

      <footer className="lfoot">
        BoloPaper is a hackathon prototype. Not affiliated with or endorsed by CBSE or NCERT. The class 8-B roster is made up.
      </footer>
    </div>
  )
}
