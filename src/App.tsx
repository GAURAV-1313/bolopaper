import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { VoiceStage } from './components/VoiceStage'
import { PaperSheet } from './components/Paper'
import { Board } from './components/Board'
import { CHAPTERS } from './data/bank'
import { continueTurnIds, didNotUnderstand, rewordOnPaper, enterMarks, greetBack, greeting, initialState, leaveMarks, respond, respondAs, respondIntents, resumeFetch, type State } from './engine/assistant'
import { MarksDesk, MarksheetPrint } from './components/Marks'
import { numbered, setB, total, type Paper } from './engine/paper'
import { BrandMark, GearIcon, PrintIcon, UndoIcon } from './components/Icons'
import { fetchStatus, speak, speechInputSupported, speechOutputSupported, stopSpeaking, useMic, useServerMic, type MicLang, type ServerStatus } from './voice/speech'
import { askLlm, needsLlm, toIntents } from './voice/understand'
import { fetchPack } from './voice/corpus'
import { clearWork, loadWork, saveWork } from './data/saved'
import { asMarksLine, readSheet, sheetReply, type Suggestion } from './voice/evaluate'
import { classLabel, ROSTER, setRoster, studentName } from './engine/marks'

/** What to print. twoUp puts two half-A4 papers on one landscape sheet, to cut in half. */
type PrintDoc = { doc: 'paper' | 'key' | 'marks'; set?: 'A' | 'B'; twoUp?: 'AB' | 'AA' }

/** Mark the teacher lines added since `before` with how they came in. */
function tagVia(n: State, before: State, via: 'voice' | 'flow' | 'typed'): State {
  const lastId = before.turns[before.turns.length - 1]?.id ?? -1
  if (!n.turns.some(t => t.id > lastId && t.who === 'teacher')) return n
  return { ...n, turns: n.turns.map(t => (t.id > lastId && t.who === 'teacher' ? { ...t, via } : t)) }
}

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
  const [st, setStRaw] = useState<State>(() => {
    // Pick up where the teacher left off: paper, edits, marks and the record survive a reload.
    const saved = loadWork()
    if (!saved) return greeting(initialState())
    const s = saved.st
    if (s.marks.roster?.length || s.marks.section) setRoster(s.marks.roster ?? [], s.marks.section)
    const copies = Object.values(s.marks.copies).filter(c => c.saved).length
    const en = s.paper
      ? `Welcome back! Your paper is just as you left it${copies ? `, with ${copies} ${copies === 1 ? 'copy' : 'copies'} marked` : ''}. What next?`
      : 'Welcome back! We were in the middle of setting up a paper. Shall we carry on?'
    const hi = s.paper
      ? `वापसी पर स्वागत है! आपका पेपर वैसा ही है जैसा छोड़ा था${copies ? `, ${copies} कॉपियाँ जाँची जा चुकी हैं` : ''}। अब क्या करें?`
      : 'वापसी पर स्वागत है! हम पेपर बना रहे थे। आगे बढ़ें?'
    continueTurnIds(s.turns)
    return greetBack(s, s.replyLang === 'hi' ? hi : en)
  })
  const setSt = setStRaw
  const [micLang, setMicLang] = useState<MicLang>('en-IN')
  const [voiceOn, setVoiceOn] = useState(true)
  const [showKey, setShowKey] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [server, setServer] = useState<ServerStatus>({ reachable: false, sarvam: false, tts: false, llm: false, evaluate: false })
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null)
  // Once a Set B is printed, the plain paper prints as Set A so the two can be told apart.
  const [usedSets, setUsedSets] = useState(false)
  const print = (p: PrintDoc) => { if (p.set === 'B' || p.twoUp === 'AB') setUsedSets(true); setPrintDoc(p) }
  const [thinking, setThinking] = useState<string | null>(null)
  const [board, setBoard] = useState(false)
  const spokenId = useRef(st.turns[st.turns.length - 1]?.id)
  const stRef = useRef(st)
  stRef.current = st
  const lastByVoice = useRef(false)
  const fragment = useRef('')
  const [held, setHeld] = useState<string | null>(null)
  const micLangRef = useRef(micLang)
  micLangRef.current = micLang

  // Rules first: free and instant. Only a line the rules cannot follow goes to the LLM (see needsLlm).
  const send = async (said: string, via: 'voice' | 'flow' | 'typed' = 'typed') => {
    const viaVoice = via === 'voice'
    lastByVoice.current = viaVoice
    const before = stRef.current
    // Tag the teacher's new line with how it came in (shown as "via Wispr Flow" on screen).
    const setSt = (n: State) => setStRaw(tagVia(n, before, via))
    // A half-sentence kept from the last recording is joined to this one.
    const joined = !!fragment.current
    const text = joined ? `${fragment.current} ${said}` : said
    fragment.current = ''
    setHeld(null)
    const ruled = respond(before, text)
    const unclear = didNotUnderstand(ruled) || needsLlm(before, ruled, text)
    // The recorder cut a spoken sentence short ("mere liye na class…"): keep it and keep listening, once.
    if (viaVoice && unclear && !joined && text.trim().split(/\s+/).length <= 5 && !before.pending && !before.awaiting && before.mode === 'paper') {
      fragment.current = text
      setHeld(text)
      mic.start(micLangRef.current)
      return
    }
    if (!server.llm || !needsLlm(before, ruled, text)) { setSt(ruled); return }
    setThinking(text)
    const out = await askLlm(text, before)
    setThinking(null)
    if (stRef.current !== before) return // something else happened meanwhile
    if (!out) { setSt(ruled); return }
    if (before.mode === 'marks' && out.marks_line) { setSt(respondAs(before, text, out.marks_line)); return }
    const intents = toIntents(out.commands ?? [])
    if (intents.length || out.say) setSt(respondIntents(before, text, intents, intents.length ? undefined : out.say ?? undefined))
    else setSt(ruled)
  }
  // A photo of the current copy: suggested marks go through the marks engine like spoken ones.
  const [sheet, setSheet] = useState<{ busy: boolean; error: string | null; notes: Record<number, Suggestion[]> }>({ busy: false, error: null, notes: {} })
  const checkPhoto = async (file: File) => {
    const before = stRef.current
    if (!before.paper || sheet.busy) return
    const roll = before.marks.current
    setSheet(s => ({ ...s, busy: true, error: null }))
    const out = await readSheet(file, before.paper)
    if (!out.ok) { setSheet(s => ({ ...s, busy: false, error: out.error })); return }
    setSheet(s => ({ busy: false, error: null, notes: { ...s.notes, [roll]: out.items } }))
    lastByVoice.current = false
    setSt(s => {
      if (s.marks.current !== roll || s.mode !== 'marks' || !s.paper) return s
      const n = respondAs(s, `Photo of roll ${roll}'s answer sheet`, asMarksLine(out.items))
      // If the marks went in cleanly, say it like a person: total, where marks were lost, what next.
      const last = n.turns[n.turns.length - 1]
      if (!last || last.who !== 'assistant' || n.marks.awaiting?.kind !== 'save') return n
      const max = Object.fromEntries(numbered(s.paper).map(x => [x.n, x.item.marks]))
      const text = sheetReply(out.items, roll, studentName(roll), max, last.lang)
      return { ...n, turns: [...n.turns.slice(0, -1), { ...last, text }] }
    })
  }
  // Many photos at once: the first is for this roll, the rest for the next rolls without marks, in order.
  // Each photo is checked when its roll comes up, so the teacher still says "haan" for every copy.
  const [queue, setQueue] = useState<{ roll: number; file: File }[]>([])
  const checkPhotos = (files: File[]) => {
    const s = stRef.current
    if (files.length === 1) { checkPhoto(files[0]); return }
    const cur = s.marks.current
    const open = ROSTER.map(r => r.roll).filter(r => !s.marks.copies[r]?.saved)
    const order = [...(s.marks.copies[cur]?.saved ? [] : [cur]), ...open.filter(r => r > cur), ...open.filter(r => r < cur)].filter((r, i, a) => a.indexOf(r) === i)
    setQueue(files.slice(0, order.length).map((file, i) => ({ roll: order[i], file })))
  }
  useEffect(() => {
    if (!queue.length || sheet.busy || st.mode !== 'marks' || st.marks.awaiting) return
    const next = queue.find(x => x.roll === st.marks.current)
    if (!next || st.marks.copies[next.roll]?.saved) return
    setQueue(q => q.filter(x => x !== next))
    checkPhoto(next.file)
  }, [queue, sheet.busy, st.mode, st.marks.current, st.marks.awaiting])
  const heard = (text: string) => send(text, 'voice')
  const browserMic = useMic(heard)
  const serverMic = useServerMic(heard)
  const mic = server.sarvam ? serverMic : browserMic
  const micSupported = server.sarvam || speechInputSupported

  // A question the teacher dictated goes into the stored bank once it is kept, so later papers can use it.
  const storedOwn = useRef(new Set<string>())
  useEffect(() => {
    if (!st.paper) return
    for (const x of numbered(st.paper)) {
      if (x.q.source !== 'teacher' || storedOwn.current.has(x.q.id)) continue
      storedOwn.current.add(x.q.id)
      fetch('/api/own', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classLevel: st.paper.meta.classLevel, subject: st.paper.meta.subject, subjectLabel: st.paper.meta.subjectLabel, question: x.q }) }).catch(() => {})
    }
  }, [st.paper])

  // "Board pe dikhao": the engine asks, the app opens it.
  useEffect(() => {
    if (!st.showBoard) return
    setBoard(true)
    setSt(s => ({ ...s, showBoard: false }))
  }, [st.showBoard])

  // Keep the work in this browser as it changes.
  useEffect(() => {
    const id = window.setTimeout(() => saveWork(st), 400)
    return () => window.clearTimeout(id)
  }, [st])

  // Ask the server what it can do now, and again every 20 s and whenever the tab comes back:
  // a server restart or a used-up budget should never leave a feature stuck on or off.
  useEffect(() => {
    const check = () => fetchStatus().then(s => { setServer(s); setSt(x => (x.canGenerate === s.llm ? x : { ...x, canGenerate: s.llm })) })
    check()
    const id = window.setInterval(check, 20_000)
    window.addEventListener('focus', check)
    return () => { window.clearInterval(id); window.removeEventListener('focus', check) }
  }, [])

  // The engine asked for questions the bank does not have: fetch them (written once, then stored), then carry on.
  useEffect(() => {
    const need = st.fetch
    if (!need) return
    let live = true
    setThinking('Writing questions…')
    fetchPack(need).then(ok => {
      if (!live) return
      setThinking(null)
      setSt(s => (s.fetch === need ? resumeFetch(s, ok) : s))
    })
    return () => { live = false }
  }, [st.fetch])

  // Speak each new assistant line. When it asked a question and you were talking, listen again.
  useEffect(() => {
    const t = st.turns[st.turns.length - 1]
    if (!t || t.who !== 'assistant' || t.id === spokenId.current) return
    spokenId.current = t.id
    const listenAgain = () => {
      const now = stRef.current
      const waiting = t.tone === 'ask' || !!now.pending || now.marks.awaiting?.kind === 'save'
      if (lastByVoice.current && waiting && micSupported) mic.start(micLangRef.current)
    }
    if (!voiceOn) return
    setSpeaking(true)
    speak(t.text, t.lang, { server: server.tts, onEnd: () => { setSpeaking(false); listenAgain() } })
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
    return { count: list.length, tot: total(st.paper), byCh, bySec, ai: list.filter(x => x.q.source === 'ai').length }
  }, [st.paper])

  const target = st.spec.totalMarks
  const setPref = (p: State['replyPref']) => setSt(s => ({ ...s, replyPref: p }))
  const savedCopies = Object.values(st.marks.copies).filter(c => c.saved).length
  const speech = server.sarvam
    ? { cls: 'on', text: server.llm ? 'Voice: Sarvam, with smart understanding' : 'Voice: Sarvam' }
    : { cls: server.reachable ? 'off' : '', text: 'Voice: this browser' }

  return (
    <div className="app">
      <div className="ambient" aria-hidden><i /><i /><i /><i /></div>
      <header className="topbar">
        <a className="brand" href="#/" aria-label="BoloPaper home"><BrandMark /><span>Bolo<b>Paper</b></span></a>

        {st.paper && (
          <nav className="tabs" role="tablist" aria-label="View">
            <button role="tab" aria-selected={st.mode === 'paper'} onClick={() => st.mode !== 'paper' && setSt(leaveMarks)}>Paper</button>
            <button role="tab" aria-selected={st.mode === 'marks'} onClick={() => st.mode !== 'marks' && setSt(enterMarks)}>Marks{savedCopies > 0 && <i className="tnum">{savedCopies}</i>}</button>
          </nav>
        )}

        <div className="topbar-right">
          <Menu label="Settings" icon={<GearIcon />} className="btn quiet icon-btn">
            {() => (
              <>
                <p className={`menu-status speech ${speech.cls}`}>{speech.text}</p>
                <button className="menu-item" onClick={() => { if (window.confirm('Clear the saved paper and all marks on this device? This cannot be undone.')) { clearWork(); window.location.reload() } }}>
                  Start fresh<small>Clears the saved paper and marks on this device</small>
                </button>
                <label className="switch">
                  <input type="checkbox" checked={voiceOn} disabled={!speechOutputSupported} onChange={e => { setVoiceOn(e.target.checked); if (!e.target.checked) stopSpeaking() }} />
                  <span className="switch-track" aria-hidden /><span>Speak replies aloud</span>
                </label>
                <label className="switch">
                  <input type="checkbox" checked={st.confirmEdits} onChange={e => setSt(s => ({ ...s, confirmEdits: e.target.checked }))} />
                  <span className="switch-track" aria-hidden /><span>Ask before saving edits</span>
                </label>
                <label className="menu-field"><span>I speak</span>
                  <select value={micLang} onChange={e => setMicLang(e.target.value as MicLang)}>
                    <option value="en-IN">English / Hinglish</option>
                    <option value="hi-IN">हिंदी</option>
                  </select>
                </label>
                <label className="menu-field"><span>Replies in</span>
                  <select value={st.replyPref} onChange={e => setPref(e.target.value as State['replyPref'])}>
                    <option value="auto">same as me</option>
                    <option value="en">English</option>
                    <option value="hi">हिंदी</option>
                  </select>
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
                  <button role="menuitem" onClick={() => { close(); print({ doc: 'paper' }) }}>Question paper{usedSets ? ', Set A' : ''}<small>{st.pending ? 'The saved version, without the red-pen change' : 'With name and roll number lines'}</small></button>
                  <button role="menuitem" onClick={() => { close(); print({ doc: 'paper', set: 'B' }) }}>Set B<small>Same questions in another order, MCQ options shuffled</small></button>
                  <button role="menuitem" onClick={() => { close(); print({ doc: 'paper', twoUp: 'AB' }) }}>Half A4: Set A and Set B<small>Both on one sheet. Cut in half; saves paper and stops copying</small></button>
                  <button role="menuitem" onClick={() => { close(); print({ doc: 'paper', twoUp: 'AA' }) }}>Half A4: two copies<small>The same paper twice on one sheet</small></button>
                  <hr />
                  <button role="menuitem" onClick={() => { close(); print({ doc: 'key' }) }}>Answer key{usedSets ? ', Set A' : ''}<small>Answers and step marks, for you</small></button>
                  {usedSets && <button role="menuitem" onClick={() => { close(); print({ doc: 'key', set: 'B' }) }}>Answer key, Set B<small>The MCQ answers move with the options</small></button>}
                  <button role="menuitem" disabled={!savedCopies} onClick={() => { close(); print({ doc: 'marks' }) }}>Marksheet<small>{savedCopies ? 'Grades, class average, space to sign' : 'Save at least one copy first'}</small></button>
                  <p className="menu-note">To send it on WhatsApp, choose “Save as PDF” in the print window.</p>
                </>
              )}
            </Menu>
          )}
        </div>
      </header>

      <main className={`main ${st.paper ? '' : 'solo'}`}>
        <VoiceStage st={st} onSend={send} mic={mic} micSupported={micSupported} micLang={micLang} speaking={speaking} thinking={thinking} held={held} />

        {st.paper && <section className="desk" aria-label={st.mode === 'marks' ? 'Marks' : 'Paper'}>
          {stats && st.mode === 'paper' && (
            <div className="deskbar">
              <div className="summary">
                {stats.bySec.map(s => <span key={s.sec}><b>{s.sec}</b> {s.count} Q · {s.marks}m</span>)}
                <span className="chap">{stats.byCh.filter(c => c.marks > 0).map(c => `Ch ${c.n}: ${c.marks}m`).join('  ·  ')}</span>
              </div>
              <div className={`total tnum ${target && target !== stats.tot ? 'off' : ''}`}>
                <b>{stats.tot}</b> marks{target && target !== stats.tot ? <em>you asked for {target}</em> : null}
              </div>
              <button className="btn quiet" onClick={() => setBoard(true)} title="One question at a time, large, for a projector or smart board">Show on board</button>
              <button className="btn quiet" onClick={() => send('undo')} disabled={!st.history.length}><UndoIcon /><span>Undo</span></button>
            </div>
          )}
          {stats && st.mode === 'marks' && (
            <div className="deskbar">
              <div className="summary"><span>Class {classLabel(st.paper!.meta.classLevel)} · say a roll number to jump to that copy</span></div>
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
              ? <MarksDesk paper={st.paper} ms={st.marks} onPick={r => send(`Roll ${r}`)} onRoster={(names, section) => { setRoster(names, section); setSt(s => ({ ...s, marks: { ...s.marks, roster: names, section } })) }} onRemark={(roll, text) => setSt(s => ({ ...s, marks: { ...s.marks, remarks: { ...(s.marks.remarks ?? {}), [roll]: text } } }))} canCheck={server.evaluate} onCheck={checkPhotos} queued={queue.map(x => x.roll)} onCancelQueue={() => setQueue([])} checking={sheet.busy} checkError={sheet.error} suggestions={sheet.notes[st.marks.current]} />
              : st.paper ? (
                <>
                  {/* What this paper is made of, in one line (Mobbin 1b, ChatGPT provenance line). */}
                  <p className="provenance">
                    Version {st.paper.version} · {stats!.count} questions from chapter{st.paper.meta.chapters.length > 1 ? 's' : ''} {st.paper.meta.chapters.join(' and ')} · {(() => {
                      const ai = stats!.ai
                      return ai === 0 ? 'picked from the hand-written bank' : ai === stats!.count ? 'written by AI for this bank, please review before use' : `${ai} written by AI, please review before use`
                    })()} · total added by code
                  </p>
                  <PaperSheet paper={st.paper} pending={st.pending} touchedUid={st.lastTouchedUid} showKey={showKey}
                    onReword={(uid, lang, text, via) => { lastByVoice.current = false; setSt(s => rewordOnPaper(s, uid, lang, text, via)) }}
                    onMeta={m => setSt(s => {
                    if (!s.paper) return s
                    const meta = { ...s.paper.meta, ...m, titleEdited: s.paper.meta.titleEdited || m.title !== undefined }
                    return { ...s, paper: { ...s.paper, meta }, pending: s.pending ? { ...s.pending, paper: { ...s.pending.paper, meta: { ...s.pending.paper.meta, ...m, titleEdited: meta.titleEdited } } } : undefined }
                  })} />
                </>
              ) : null}
          </div>
        </section>}
      </main>

      {board && st.paper && <Board paper={st.paper} serverVoice={server.tts} onClose={() => setBoard(false)} />}
      {printDoc && st.paper && <PrintRoot job={printDoc} paper={st.paper} st={st} usedSets={usedSets} />}
    </div>
  )
}

/** Only the chosen document is in the page while printing. */
function PrintRoot({ job, paper, st, usedSets }: { job: PrintDoc; paper: Paper; st: State; usedSets: boolean }) {
  const a: Paper = usedSets || job.twoUp === 'AB' ? { ...paper, meta: { ...paper.meta, set: 'A' } } : paper
  if (job.doc === 'marks') return <div className="print-root"><MarksheetPrint paper={paper} ms={st.marks} /></div>
  if (job.twoUp) {
    const right = job.twoUp === 'AB' ? setB(paper) : paper
    return (
      <div className="print-root two-up">
        <PaperSheet paper={job.twoUp === 'AB' ? a : paper} showKey={false} variant="print" />
        <PaperSheet paper={right} showKey={false} variant="print" />
      </div>
    )
  }
  const p = job.set === 'B' ? setB(paper) : a
  return <div className="print-root"><PaperSheet paper={p} showKey={job.doc === 'key'} variant={job.doc === 'key' ? 'key' : 'print'} /></div>
}
