// Development only: the three print documents for the demo paper, so the A4 output can be checked with headless Chrome.
import { PaperSheet } from '../components/Paper'
import { MarksheetPrint } from '../components/Marks'
import { demoStateAt } from '../data/demoScript'
import { respond, type State } from '../engine/assistant'

export function PrintPreview({ doc }: { doc: string }) {
  let s: State = demoStateAt(3, 'en')
  for (const l of ['marks entry', 'ek ek do dedh teen', 'haan', 'ek zero do do teen', 'haan', 'zero ek ek do dedh', 'haan']) s = respond(s, l)
  return (
    <div className="app">
      <div className="print-root" style={{ display: 'block' }}>
        {doc === 'marks' ? <MarksheetPrint paper={s.paper!} ms={s.marks} />
          : <PaperSheet paper={s.paper!} showKey={doc === 'key'} variant={doc === 'key' ? 'key' : 'print'} />}
      </div>
    </div>
  )
}
