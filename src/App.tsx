import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Board } from './components/Board'
import { EmptySheet, PaperSheet } from './components/Paper'
import { CHAPTERS } from './data/bank'
import { enterMarks, greeting, initialState, leaveMarks, respond, type State } from './engine/assistant'
import { MarksDesk, MarksheetPrint } from './components/Marks'
import { numbered, total } from './engine/paper'
import { BrandMark, GearIcon, PrintIcon, UndoIcon } from './components/Icons'
import { fetchStatus, speak, speechInputSupported, speechOutputSupported, stopSpeaking, useMic, useServerMic, type MicLang, type ServerStatus } from './voice/speech'

type PrintDoc = 'paper' | 'key' | 'marks'

/** A small popover menu that closes on Esc or an outside click. */
function Menu({ label, icon, className, children }: { label: string; icon?: ReactNode; className: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button className={className} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>{icon}<span>{label}</span></button>
      {open && <div className="menu-pop" role="menu">{children(() => setOpen(false))}</div>}
    </div>
  )
}

export default function App() {
  const [st, setSt] = useState<State>(() => greeting(initialState()))
  const [micLang, setMicLang] = useState<MicLang>('en-IN')
  const [voiceOn, setVoiceOn] = useState(true)
  const [showKey, setShowKey] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [server, setServer] = useState<ServerStatus>({ reachable: false, sarvam: false })
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null)
  const spokenId = useRef(st.turns[st.turns.length - 1]?.id)

  const send = (text: string) => setSt(s => respond(s, text))
  const browserMic = useMic(send)
  const serverMic = useServerMic(send)
  const mic = server.sarvam ? serverMic : browserMic
  const micSupported = server.sarvam || speechInputSupported

  useEffect(() => { fetchStatus().then(setServer) }, [])

  // Speak each new assistant line, briefly.
  useEffect(() => {
    const t = st.turns[st.turns.length - 1]
    if (!t || t.who !== 'assistant' || t.id === spokenId.current) return
    spokenId.current = t.id
    if (!voiceOn) return
    setSpeaking(true)
    speak(t.text, t.lang, () => setSpeaking(false))
  }, [st.turns, voiceOn])

  // Bring the question being changed into view.
  useEffect(() => {
    const el = document.querySelector('.desk .pen-new, .desk .q.struck, .desk .q.marks, .desk .q.touched')
    el?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [st.pending, st.lastTouchedUid, st.paper?.version])

  // Switching to marks, or to another roll, shows that copy from the top.
  useEffect(() => {
    if (st.mode === 'marks') document.querySelector('.desk-scroll')?.scrollTo({ top: 0 })
  }, [st.mode, st.marks.current])

  // Print only the chosen document: render it, print, then remove it.
  useEffect(() => {
    if (!printDoc) return
    const done = () => setPrintDoc(null)
    window.addEventListener('afterprint', done, { once: true })
    const id = window.setTimeout(() => window.print(), 50)
    return () => { window.clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [printDoc])

  const stats = useMemo(() => {
    if (!st.paper) return null
    const list = numbered(st.paper)
    const byCh = CHAPTERS.map(c => ({ n: c.n, marks: list.filter(x => x.q.chapter === c.n).reduce((s, x) => s + x.item.marks, 0) }))
    const bySec = [...new Set(list.map(x => x.section))].map(sec => {
      const xs = list.filter(x => x.section === sec)
      return { sec, count: xs.length, marks: xs.reduce((s, x) => s + x.item.marks, 0) }
    })
    return { count: list.length, tot: total(st.paper), byCh, bySec }
  }, [st.paper])

  const target = st.spec.totalMarks
  const setPref = (p: State['replyPref']) => setSt(s => ({ ...s, replyPref: p }))
  const savedCopies = Object.values(st.marks.copies).filter(c => c.saved).length
  const speech = server.sarvam ? { cls: 'on', text: 'Sarvam speech' } : { cls: server.reachable ? 'off' : '', text: server.reachable ? 'Browser speech · Sarvam key not set' : 'Browser speech' }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="BoloPaper home"><BrandMark /><span>Bolo<b>Paper</b></span></a>

        {st.paper && (
          <nav className="tabs" role="tablist" aria-label="View">
            <button role="tab" aria-selected={st.mode === 'paper'} onClick={() => st.mode !== 'paper' && setSt(leaveMarks)}>Paper</button>
            <button role="tab" aria-selected={st.mode === 'marks'} onClick={() => st.mode !== 'marks' && setSt(enterMarks)}>Marks{savedCopies > 0 && <i className="tnum">{savedCopies}</i>}</button>
          </nav>
        )}

        <div className="topbar-right">
          <span className={`speech ${speech.cls}`} title="Which service turns your voice into text">{speech.text}</span>
          <Menu label="Settings" icon={<GearIcon />} className="btn quiet icon-btn">
            {() => (
              <>
                <label className="switch">
                  <input type="checkbox" checked={voiceOn} disabled={!speechOutputSupported} onChange={e => { setVoiceOn(e.target.checked); if (!e.target.checked) stopSpeaking() }} />
                  <span className="switch-track" aria-hidden /><span>Speak replies aloud</span>
                </label>
                <label className="switch">
                  <input type="checkbox" checked={st.confirmEdits} onChange={e => setSt(s => ({ ...s, confirmEdits: e.target.checked }))} />
                  <span className="switch-track" aria-hidden /><span>Ask before saving edits</span>
                </label>
                <label className="switch">
                  <input type="checkbox" checked={showKey} disabled={!st.paper} onChange={e => setShowKey(e.target.checked)} />
                  <span className="switch-track" aria-hidden /><span>Show answers on the paper</span>
                </label>
              </>
            )}
          </Menu>
          {st.paper && (
            <Menu label="Print" icon={<PrintIcon />} className="btn primary">
              {close => (
                <>
                  <button role="menuitem" onClick={() => { close(); setPrintDoc('paper') }}>Question paper<small>{st.pending ? 'The saved version, without the red-pen change' : 'With name and roll number lines'}</small></button>
                  <button role="menuitem" onClick={() => { close(); setPrintDoc('key') }}>Answer key<small>Answers and step marks, for you</small></button>
                  <button role="menuitem" disabled={!savedCopies} onClick={() => { close(); setPrintDoc('marks') }}>Marksheet<small>{savedCopies ? 'Saved copies, class average, space to sign' : 'Save at least one copy first'}</small></button>
                </>
              )}
            </Menu>
          )}
        </div>
      </header>

      <main className="main">
        <Board st={st} onSend={send} mic={mic} micSupported={micSupported} micLang={micLang} setMicLang={setMicLang} setPref={setPref} speaking={speaking} />

        <section className="desk" aria-label={st.mode === 'marks' ? 'Marks' : 'Paper'}>
          {stats && st.mode === 'paper' && (
            <div className="deskbar">
              <div className="summary">
                {stats.bySec.map(s => <span key={s.sec}><b>{s.sec}</b> {s.count} Q · {s.marks}m</span>)}
                <span className="chap">{stats.byCh.filter(c => c.marks > 0).map(c => `Ch ${c.n}: ${c.marks}m`).join('  ·  ')}</span>
              </div>
              <div className={`total tnum ${target && target !== stats.tot ? 'off' : ''}`}>
                <b>{stats.tot}</b> marks{target && target !== stats.tot ? <em>you asked for {target}</em> : null}
              </div>
              <button className="btn quiet" onClick={() => send('undo')} disabled={!st.history.length}><UndoIcon /><span>Undo</span></button>
            </div>
          )}
          {stats && st.mode === 'marks' && (
            <div className="deskbar">
              <div className="summary"><span>Class 8-B · say a roll number to jump to that copy</span></div>
              <button className="btn quiet" onClick={() => send('class report')}>Class report</button>
              <button className="btn quiet" onClick={() => send('undo')} disabled={!st.marks.undo.length}><UndoIcon /><span>Undo last mark</span></button>
            </div>
          )}

          {/* A change waiting for "haan" stays visible across the paper (Mobbin 5d, Lovable). */}
          {st.pending && st.mode === 'paper' && (
            <div className="pen-banner" role="status">
              <span>Red-pen change, not saved yet. Say <b>“haan”</b> to keep it.</span>
              <button className="btn pen" onClick={() => send('haan')}>Keep change</button>
              <button className="btn quiet" onClick={() => send('nahi')}>Drop it</button>
            </div>
          )}

          <div className="desk-scroll">
            {st.paper && st.mode === 'marks'
              ? <MarksDesk paper={st.paper} ms={st.marks} onPick={r => send(`Roll ${r}`)} />
              : st.paper ? (
                <>
                  {/* What this paper is made of, in one line (Mobbin 1b, ChatGPT provenance line). */}
                  <p className="provenance">
                    Version {st.paper.version} · {stats!.count} questions from chapter{st.paper.meta.chapters.length > 1 ? 's' : ''} {st.paper.meta.chapters.join(' and ')} · picked from the demo question bank, not generated · total added by code
                  </p>
                  <PaperSheet paper={st.paper} pending={st.pending} touchedUid={st.lastTouchedUid} showKey={showKey} />
                </>
              ) : <EmptySheet canSpeak={micSupported} onSpeak={() => mic.start(micLang)} />}
          </div>
        </section>
      </main>

      {printDoc && st.paper && (
        <div className="print-root">
          {printDoc === 'marks'
            ? <MarksheetPrint paper={st.paper} ms={st.marks} />
            : <PaperSheet paper={st.paper} showKey={printDoc === 'key'} variant={printDoc === 'key' ? 'key' : 'print'} />}
        </div>
      )}
    </div>
  )
}
