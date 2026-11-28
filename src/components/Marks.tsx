import { useMemo, useState } from 'react'
import { CLASS_NAME, copyTotal, entryOf, questionStats, ROSTER, studentName, toCSV, verifyLog, type MarksState } from '../engine/marks'
import { numbered, total, type Paper } from '../engine/paper'
import { DownloadIcon } from './Icons'

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

interface Props {
  paper: Paper
  ms: MarksState
  onPick: (roll: number) => void
}

export function MarksDesk({ paper, ms, onPick }: Props) {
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
    a.download = `marks-class-${CLASS_NAME}-v${paper.version}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="marks">
      {/* Live count of saved copies (Mobbin 4c). */}
      <div className="marks-progress" aria-label="Copies saved">
        <span><b>{savedCount} of {ROSTER.length}</b> copies saved, class {CLASS_NAME}{savedCount < ROSTER.length ? `. Next without marks: roll ${ROSTER.find(r => !ms.copies[r.roll]?.saved)?.roll}` : '. All copies done.'}</span>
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
      </section>

      <section className="sheet roster" aria-label="Marksheet">
        <div className="roster-head">
          <h2>Marksheet, class {CLASS_NAME}</h2>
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
  const lastHash = ms.log[ms.log.length - 1]?.hash
  return (
    <article className="sheet ms-print" aria-label="Marksheet for printing">
      <h1>Marksheet, class {CLASS_NAME}</h1>
      <p className="ms-sub">{paper.meta.school} · {paper.meta.title}, version {paper.version} · maximum {max} marks · {saved.length} of {ROSTER.length} copies saved</p>
      <div className="roster">
        <table>
          <thead>
            <tr>
              <th scope="col">Roll</th><th scope="col" className="col-name">Name</th>
              {list.map(x => <th key={x.item.uid} scope="col" className={weakest.has(x.item.uid) ? 'weak' : ''}>Q{x.n}<small>/{fmt(x.item.marks)}</small></th>)}
              <th scope="col">Total<small>/{max}</small></th>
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
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <div className="ms-sign"><span>Checked by</span><span>Date</span></div>
      <p className="ms-note">Only copies saved after the teacher said yes are listed. Marks record: {ms.log.length} entries, {broken === null ? 'intact' : `entry ${broken} was changed`}{lastHash ? `, last fingerprint ${lastHash}` : ''}.</p>
    </article>
  )
}
