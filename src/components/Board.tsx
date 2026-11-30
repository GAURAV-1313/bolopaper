// Board mode: the paper one question at a time, large enough for a projector or smart board.
// For revising a test in class, or reading it out to children who cannot read yet.
import { useEffect, useState } from 'react'
import { matchOrder } from '../data/bank'
import { numbered, type Paper } from '../engine/paper'
import { speak, stopSpeaking } from '../voice/speech'
import { matchKey } from './Paper'

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi']

export function Board({ paper, onClose, serverVoice }: { paper: Paper; onClose: () => void; serverVoice: boolean }) {
  const list = numbered(paper)
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState(false)
  const lang = paper.meta.lang
  const x = list[Math.min(i, list.length - 1)]
  const pick = (v: { en: string; hi: string }) => (lang === 'en' || v.en === v.hi ? [v.en] : lang === 'hi' ? [v.hi] : [v.hi, v.en])

  const go = (d: number) => { stopSpeaking(); setAnswer(false); setI(n => Math.max(0, Math.min(list.length - 1, n + d))) }
  const readAloud = () => {
    const l = lang === 'en' ? 'en' : 'hi'
    const v = (o: { en: string; hi: string }) => (l === 'en' ? o.en : o.hi)
    const opts = x.q.options?.map((o, k) => `${String.fromCharCode(65 + k)}. ${v(o)}`).join('. ') ?? ''
    speak(`${l === 'hi' ? 'सवाल' : 'Question'} ${x.n}. ${v(x.q.text)} ${opts}`, l, { server: serverVoice })
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { stopSpeaking(); onClose() }
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1) }
      else if (e.key.toLowerCase() === 'a') setAnswer(v => !v)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })

  if (!x) return null
  const order = x.q.pairs ? matchOrder(x.q) : []
  return (
    <div className="board" role="dialog" aria-modal="true" aria-label="Paper on the board">
      <header className="board-top">
        <span>{paper.meta.subjectLabel.en}, class {paper.meta.classLevel} · Section {x.section}</span>
        <span className="tnum">{x.n} / {list.length}</span>
        <button className="board-btn" onClick={() => { stopSpeaking(); onClose() }}>Close <kbd>Esc</kbd></button>
      </header>

      <main className="board-q" aria-live="polite">
        <div className="board-n">Q{x.n}<small>{x.item.marks} {x.item.marks === 1 ? 'mark' : 'marks'}</small></div>
        <div className="board-text">
          {pick(x.q.text).map((t, k) => <p key={k} lang={k === 0 && lang !== 'en' ? 'hi' : undefined} className={k ? 'tr' : ''}>{t}</p>)}
          {x.q.options && (
            <ol className="board-opts">
              {x.q.options.map((o, k) => (
                <li key={k} className={answer && k === x.q.answerIndex ? 'right' : ''}><b>{String.fromCharCode(97 + k)}</b>{pick(o).join(' / ')}</li>
              ))}
            </ol>
          )}
          {x.q.pairs && (
            <div className="board-pairs">
              <ol>{x.q.pairs.map((p, k) => <li key={k}><b>{ROMAN[k]}</b>{pick(p.left).join(' / ')}</li>)}</ol>
              <ol>{x.q.pairs.map((_, k) => <li key={k}><b>{String.fromCharCode(97 + k)}</b>{pick(x.q.pairs![order[k]].right).join(' / ')}</li>)}</ol>
            </div>
          )}
          {answer && !x.q.options && (
            <p className="board-answer">{x.q.pairs ? matchKey(x.q) : pick(x.q.answer).join(' / ')}</p>
          )}
        </div>
      </main>

      <footer className="board-foot">
        <button className="board-btn" onClick={() => go(-1)} disabled={i === 0}>Previous <kbd>←</kbd></button>
        <button className="board-btn" onClick={readAloud}>Read aloud</button>
        <button className="board-btn" onClick={() => setAnswer(v => !v)} aria-pressed={answer}>{answer ? 'Hide answer' : 'Show answer'} <kbd>A</kbd></button>
        <button className="board-btn next" onClick={() => go(1)} disabled={i === list.length - 1}>Next <kbd>→</kbd></button>
      </footer>
    </div>
  )
}
