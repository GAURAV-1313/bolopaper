import { useMemo, useState } from 'react'
import { classLabel, classSummary, copyTotal, entryOf, gradeOf, questionStats, ROSTER, studentName, toCSV, verifyLog, type MarksState } from '../engine/marks'
import { ClassList, ParentMessage, PrincipalSummary } from './ClassTools'
import { numbered, total, type Paper } from '../engine/paper'
import { DownloadIcon } from './Icons'
import type { Suggestion } from '../voice/evaluate'
import { sampleSheet } from '../voice/sampleSheet'

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

interface Props {
  paper: Paper
  ms: MarksState
  onPick: (roll: number) => void
  onRoster?: (names: string[], section: string) => void
  onRemark?: (roll: number, text: string) => void
  canCheck?: boolean
  onCheck?: (files: File[]) => void
  /** Rolls whose photos are waiting to be checked. */
  queued?: number[]
  onCancelQueue?: () => void
  checking?: boolean
  checkError?: string | null
  suggestions?: Suggestion[]
}

export function MarksDesk({ paper, ms, onPick, onRoster, onRemark, canCheck, onCheck, checking, checkError, suggestions, queued = [], onCancelQueue }: Props) {
  const [messageFor, setMessageFor] = useState<number | null>(null)
  const list = numbered(paper)
  const max = total(paper)
  const cur = ms.current
  const e = entryOf(ms, cur)
  const tot = copyTotal(e)
  const filled = list.filter(x => e.values[x.item.uid] !== undefined).length
  const askingUid = ms.awaiting?.kind === 'value' ? ms.awaiting.uid : undefined
  const stats = useMemo(() => questionStats(ms, paper), [ms, paper])
  const savedCount = Object.values(ms.copies).filter(c => c.saved).length
  const weakest = useMemo(() => new Set(savedCount ? stats.filter(s => s.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, 2).map(s => s.uid) : []), [stats, savedCount])
  const broken = verifyLog(ms.log)
  const [showLog, setShowLog] = useState(false)

  const download = () => {
    const blob = new Blob(['﻿' + toCSV(ms, paper)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `marks-class-${classLabel(paper.meta.classLevel)}-v${paper.version}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="marks">
      {onRoster && <ClassList classLevel={paper.meta.classLevel} onSave={onRoster} />}
      {/* Live count of saved copies (Mobbin 4c). */}
      <div className="marks-progress" aria-label="Copies saved">
        <span><b>{savedCount} of {ROSTER.length}</b> copies saved, class {classLabel(paper.meta.classLevel)}{savedCount < ROSTER.length ? `. Next without marks: roll ${ROSTER.find(r => !ms.copies[r.roll]?.saved)?.roll}` : '. All copies done.'}</span>
        <span className="bar" aria-hidden><i style={{ width: `${(savedCount / ROSTER.length) * 100}%` }} /></span>
      </div>
      <section className="copy" aria-label={`Copy of roll ${cur}`}>
        <header className="copy-head">
          <div>
            <div className="copy-roll">Roll {cur}</div>
            <div className="copy-name">{studentName(cur)}</div>
          </div>
          <div className={`copy-status ${e.saved ? 'saved' : filled ? 'draft' : ''}`}>
            {e.saved ? 'Saved' : filled ? `${filled} of ${list.length} marked` : 'Waiting for marks'}
          </div>
          <div className="copy-total"><b>{fmt(tot)}</b><span>/ {max}</span></div>
        </header>
        {e.saved && onRemark && messageFor !== cur && (
          <button className="btn quiet parent-btn" onClick={() => setMessageFor(cur)}>Message {studentName(cur).split(' ')[0]}’s parent</button>
        )}
        {messageFor === cur && onRemark && (
          <ParentMessage paper={paper} ms={ms} roll={cur} name={studentName(cur)} onRemark={onRemark} onClose={() => setMessageFor(null)} />
        )}
        <ol className="cells">
          {list.map(x => {
            const m = e.values[x.item.uid]
            return (
              <li key={x.item.uid} className={`cell ${m ? 'has' : ''} ${askingUid === x.item.uid ? 'asking' : ''} ${m?.na ? 'na' : ''}`}>
                <span className="cell-q">Q{x.n}</span>
                <span className="cell-v">{m ? (m.na ? 'NA' : fmt(m.v)) : ''}</span>
                <span className="cell-max">/{fmt(x.item.marks)}</span>
              </li>
            )
          })}
        </ol>
        {/* ✓ / ⚠ per check with a count, never colour alone (Mobbin 3d HubSpot; ui_research Q4). */}
        <p className="copy-foot">
          {filled === list.length ? <span className="ok">All {list.length} questions marked</span> : <span className="todo">{filled} of {list.length} marked, {list.length - filled} to go</span>}
          {askingUid && <span className="off">1 mark to check</span>}
          {e.writtenTotal !== undefined && (filled < list.length
            ? <span className="todo">Copy says {fmt(e.writtenTotal)}</span>
            : e.writtenTotal === tot ? <span className="ok">Matches the {fmt(e.writtenTotal)} written on the copy</span>
            : <span className="off">Copy says {fmt(e.writtenTotal)}, questions add up to {fmt(tot)}</span>)}
          {e.saved && <span className="ok">Saved after you said yes</span>}
        </p>
        {e.words.length > 0 && (
          <p className="heard">Heard: {e.words.map((w, i) => <q key={i}>{w}</q>)}</p>
        )}

        {/* Check from a photo: the app suggests, the teacher decides. */}
        {onCheck && !e.saved && (
          <div className="photo-check">
            <label className={`btn quiet ${!canCheck || checking ? 'disabled' : ''}`}>
              <input type="file" accept="image/*" capture="environment" hidden disabled={!canCheck || checking}
                onChange={ev => { const f = [...(ev.target.files ?? [])]; ev.target.value = ''; if (f.length) onCheck(f) }} />
              <span aria-hidden>📷</span><span>{checking ? 'Reading the handwriting…' : suggestions ? 'Check another photo' : 'Check a photo of this copy'}</span>
            </label>
            <label className={`btn quiet ${!canCheck || checking ? 'disabled' : ''}`}>
              <input type="file" accept="image/*" multiple hidden disabled={!canCheck || checking}
                onChange={ev => { const f = [...(ev.target.files ?? [])]; ev.target.value = ''; if (f.length) onCheck(f) }} />
              <span>Check many copies</span>
            </label>
            <button className="btn quiet" title="A made-up handwritten answer sheet for this paper, with a few mistakes, to try photo checking" onClick={async () => {
              const blob = await sampleSheet(paper, cur, studentName(cur))
              const a = document.createElement('a')
              a.href = URL.createObjectURL(blob)
              a.download = `sample-copy-roll-${cur}-${studentName(cur).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
              a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 1000)
            }}>Sample copy for {studentName(cur).split(' ')[0]}</button>
            <span className="photo-hint">{canCheck ? 'Pick several photos in roll order to check copy after copy. It suggests marks from the answer key. You decide, and nothing is saved until you say “haan”.' : 'Photo checking is off: the server has no OpenAI or OpenRouter key, or its photo budget is used up. You can still say the marks.'}</span>
          </div>
        )}
        {queued.length > 0 && (
          <p className="photo-queue" role="status">
            <span>{queued.length} more {queued.length === 1 ? 'photo' : 'photos'} waiting, for roll {queued.join(', ')}. Each is checked when you reach that roll; say “haan” to save each copy.</span>
            {onCancelQueue && <button className="btn quiet" onClick={onCancelQueue}>Stop</button>}
          </p>
        )}
        {checkError && <p className="photo-err" role="alert">{checkError}</p>}
        {suggestions && suggestions.length > 0 && (
          <div className="suggested" aria-label="Marks suggested from the photo">
            <p className="suggested-h">Suggested from the photo. To change one, say it: “Q3 saadhe teen”.</p>
            <ol>
              {suggestions.map(sg => {
                const x = list.find(y => y.n === sg.n)
                const now = x ? e.values[x.item.uid] : undefined
                const changed = now !== undefined && !now.na && now.v !== sg.marks
                return (
                  <li key={sg.n} className={changed ? 'changed' : ''}>
                    <b>Q{sg.n}</b>
                    <span className="sg-m tnum">{changed ? <><s>{fmt(sg.marks)}</s> {fmt(now!.v as number)}</> : fmt(sg.marks)}<i>/{x ? fmt(x.item.marks) : ''}</i></span>
                    <span className="sg-r">{sg.attempted ? sg.reason : `Not found on the sheet. ${sg.reason}`}{changed ? ' · changed by you' : ''}</span>
                  </li>
                )
              })}
            </ol>
          </div>
        )}
      </section>

      {savedCount > 0 && <PrincipalSummary paper={paper} ms={ms} />}

      <section className="sheet roster" aria-label="Marksheet">
        <div className="roster-head">
          <h2>Marksheet, class {classLabel(paper.meta.classLevel)}</h2>
          <span>{savedCount} of {ROSTER.length} saved</span>
          <button className="btn quiet" onClick={download}><DownloadIcon /><span>Download for Excel</span></button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Roll</th>
                <th scope="col" className="col-name">Name</th>
                {list.map(x => <th key={x.item.uid} scope="col" className={weakest.has(x.item.uid) ? 'weak' : ''}>Q{x.n}<small>/{fmt(x.item.marks)}</small></th>)}
                <th scope="col">Total<small>/{max}</small></th>
                <th scope="col" title="CBSE-style grade">Grade</th>
                <th scope="col" className="msg"><span className="sr-only">Parent message</span></th>
              </tr>
            </thead>
            <tbody>
              {ROSTER.map(s => {
                const ce = ms.copies[s.roll]
                return (
                  <tr key={s.roll} className={`${s.roll === cur ? 'cur' : ''} ${ce?.saved ? 'saved' : ''}`} onClick={() => onPick(s.roll)}>
                    <td>{s.roll}</td>
                    <td className="col-name">{s.name}</td>
                    {list.map(x => { const m = ce?.values[x.item.uid]; return <td key={x.item.uid}>{m ? (m.na ? 'NA' : fmt(m.v)) : ''}</td> })}
                    <td className="tot">{ce ? fmt(copyTotal(ce)) : ''}{ce?.saved && <span className="tick" aria-label="saved"> ✓</span>}</td>
                    <td className="grade">{ce?.saved ? gradeOf(ce.saved.total, max) : ''}</td>
                    <td className="msg">{ce?.saved && onRemark && <button className="row-msg" title="Message the parent" aria-label={`Message ${s.name}'s parent`} onClick={ev => { ev.stopPropagation(); onPick(s.roll); setMessageFor(s.roll) }}>✉</button>}</td>
                  </tr>
                )
              })}
            </tbody>
            {savedCount > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>Class average</td>
                  {stats.map(st => (
                    <td key={st.uid} className={weakest.has(st.uid) ? 'weak' : ''}>
                      <span className="pct" style={{ ['--p' as string]: `${st.pct}%` }}>{Math.round(st.pct)}%</span>
                    </td>
                  ))}
                  <td>{fmt(Object.values(ms.copies).filter(c => c.saved).reduce((a, c) => a + c.saved!.total, 0) / savedCount)}</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {savedCount > 0 && <p className="weak-note">Lowest scoring questions are marked in red. Say “class report” to hear them.</p>}
      </section>

      <section className="record" aria-label="Marks record">
        <button className="record-toggle" onClick={() => setShowLog(v => !v)} aria-expanded={showLog}>
          <span>Marks record: {ms.log.length} saved {ms.log.length === 1 ? 'copy' : 'copies'}</span>
          <span className={broken === null ? 'chain-ok' : 'chain-bad'}>{broken === null ? 'Record intact' : `Entry ${broken} was changed`}</span>
          <span className="zero">Saved without the teacher’s yes: 0</span>
        </button>
        {showLog && (
          <ol className="log">
            {[...ms.log].reverse().map(l => (
              <li key={l.seq}>
                {/* "actor verb object · time" (Mobbin 6e Discord audit log; Pinterest #5 Activity Timeline) */}
                <span className="log-seq">#{l.seq}</span>
                <span className="log-line">You <b>saved</b> roll {l.roll}, {studentName(l.roll)}: {fmt(l.total)} / {l.max} · {new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <code title="Fingerprint of this entry, linked to the one before">{l.prevHash} → {l.hash}</code>
                <span className="log-words">You said: {l.words.map((w, i) => <q key={i}>{w}</q>)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

/** The marksheet as it prints: every student, the class average, the weakest questions, and space to sign. */
export function MarksheetPrint({ paper, ms }: { paper: Paper; ms: MarksState }) {
  const list = numbered(paper)
  const max = total(paper)
  const stats = questionStats(ms, paper)
  const saved = Object.values(ms.copies).filter(c => c.saved)
  const weakest = new Set(saved.length ? stats.filter(s => s.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, 2).map(s => s.uid) : [])
  const broken = verifyLog(ms.log)
  const sum = classSummary(ms, paper)
  const lastHash = ms.log[ms.log.length - 1]?.hash
  return (
    <article className="sheet ms-print" aria-label="Marksheet for printing">
      <h1>Marksheet, class {classLabel(paper.meta.classLevel)}</h1>
      <p className="ms-sub">{paper.meta.school} · {paper.meta.title}, version {paper.version} · maximum {max} marks · {saved.length} of {ROSTER.length} copies saved</p>
      <div className="roster">
        <table>
          <thead>
            <tr>
              <th scope="col">Roll</th><th scope="col" className="col-name">Name</th>
              {list.map(x => <th key={x.item.uid} scope="col" className={weakest.has(x.item.uid) ? 'weak' : ''}>Q{x.n}<small>/{fmt(x.item.marks)}</small></th>)}
              <th scope="col">Total<small>/{max}</small></th>
              <th scope="col">Grade</th>
            </tr>
          </thead>
          <tbody>
            {ROSTER.map(s => {
              const ce = ms.copies[s.roll]
              return (
                <tr key={s.roll}>
                  <td>{s.roll}</td><td className="col-name">{s.name}</td>
                  {list.map(x => { const m = ce?.saved ? ce.values[x.item.uid] : undefined; return <td key={x.item.uid}>{m ? (m.na ? 'NA' : fmt(m.v)) : ''}</td> })}
                  <td className="tot">{ce?.saved ? fmt(ce.saved.total) : ''}</td>
                  <td>{ce?.saved ? gradeOf(ce.saved.total, max) : ''}</td>
                </tr>
              )
            })}
          </tbody>
          {saved.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={2}>Class average</td>
                {stats.map(st => <td key={st.uid} className={weakest.has(st.uid) ? 'weak' : ''}>{Math.round(st.pct)}%</td>)}
                <td>{fmt(saved.reduce((a, c) => a + c.saved!.total, 0) / saved.length)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {sum && <p className="ms-grades">Passed (33% or more): {sum.passed} of {sum.saved} · Grades: {sum.grades.map(g => `${g.g} ${g.count}`).join(', ')}{sum.needHelp.length ? ` · Need extra help: ${sum.needHelp.map(r => r.name).join(', ')}` : ''}</p>}
      <div className="ms-sign"><span>Checked by</span><span>Principal</span><span>Date</span></div>
      <p className="ms-note">Only copies saved after the teacher said yes are listed. Marks record: {ms.log.length} entries, {broken === null ? 'intact' : `entry ${broken} was changed`}{lastHash ? `, last fingerprint ${lastHash}` : ''}.</p>
    </article>
  )
}
