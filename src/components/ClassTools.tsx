// Two things a teacher needs around marks entry: their own class list, and a note to each parent.
// Both are plain text boxes, so Wispr Flow can fill them by dictation. Nothing here calls a paid service.
import { useMemo, useState } from 'react'
import { chapterTitle } from '../data/bank'
import { CLASS, classSummary, copyTotal, parseNames, PASS_PCT, ROSTER, SAMPLE_NAMES, type MarksState } from '../engine/marks'
import { numbered, total, type Paper } from '../engine/paper'

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

/** "Class 8-B · 12 students": change the list by pasting or dictating names. */
export function ClassList({ classLevel, onSave }: { classLevel: number; onSave: (names: string[], section: string) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [section, setSection] = useState(CLASS.section)
  const sample = ROSTER.length === SAMPLE_NAMES.length && ROSTER.every((s, i) => s.name === SAMPLE_NAMES[i])
  const names = parseNames(text)
  const start = () => { setText(ROSTER.map(s => s.name).join('\n')); setSection(CLASS.section); setOpen(true) }
  return (
    <section className="classlist" aria-label="Class list">
      <div className="classlist-row">
        <span><b>Class {classLevel}-{CLASS.section}</b> · {ROSTER.length} students{sample ? ' (a sample list)' : ''}</span>
        {!open && <button className="btn quiet" onClick={start}>{sample ? 'Add your class list' : 'Change class list'}</button>}
      </div>
      {open && (
        <div className="classlist-edit">
          <label className="field">
            <span>Names in roll order. Paste them, or click here and dictate with Wispr Flow (“roll 1 Aman Gupta, roll 2 Riya Sharma…”).</span>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={6} placeholder={'Aman Gupta\nRiya Sharma\n…'} />
          </label>
          <div className="classlist-foot">
            <label className="field inline"><span>Section</span><input value={section} onChange={e => setSection(e.target.value)} maxLength={4} /></label>
            <span className="count">{names.length} {names.length === 1 ? 'name' : 'names'} found</span>
            <button className="btn quiet" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn primary" disabled={!names.length} onClick={() => { onSave(names, section); setOpen(false) }}>Save class list</button>
          </div>
        </div>
      )}
    </section>
  )
}

/** A message for one child's parent: marks, where they did well, what to practise, and the teacher's note. */
export function ParentMessage({ paper, ms, roll, name, onRemark, onClose }: {
  paper: Paper; ms: MarksState; roll: number; name: string; onRemark: (roll: number, text: string) => void; onClose: () => void
}) {
  const [lang, setLang] = useState<'hi' | 'en'>(paper.meta.lang === 'en' ? 'en' : 'hi')
  const remark = ms.remarks?.[roll] ?? ''
  const msg = useMemo(() => {
    const c = ms.copies[roll]
    if (!c?.saved) return ''
    const list = numbered(paper)
    const max = total(paper)
    const got = copyTotal(c)
    const pct = (n: number, uid: string) => (c.values[uid]?.v ?? 0) / n
    const weakCh = [...new Set(list.filter(x => pct(x.item.marks, x.item.uid) < 0.5).map(x => x.q.chapter))]
    const strongCh = [...new Set(list.filter(x => pct(x.item.marks, x.item.uid) === 1).map(x => x.q.chapter))].filter(ch => !weakCh.includes(ch))
    const first = name.split(' ')[0]
    const subj = paper.meta.subjectLabel
    const t = (ch: number, l: 'en' | 'hi') => chapterTitle(ch)?.[l] ?? `${l === 'hi' ? 'चैप्टर' : 'chapter'} ${ch}`
    const exam = paper.meta.titleEdited ? paper.meta.title : (lang === 'hi' ? 'यूनिट टेस्ट' : paper.meta.title)
    const when = paper.meta.date ? (lang === 'hi' ? ` (${paper.meta.date})` : ` on ${paper.meta.date}`) : ''
    if (lang === 'hi') {
      return [
        `नमस्ते,`,
        `${first} के ${subj.hi} ${exam}${when} में ${max} में से ${fmt(got)} अंक आए हैं।`,
        strongCh.length ? `${strongCh.map(ch => t(ch, 'hi')).join(' और ')} में बहुत अच्छा किया।` : '',
        weakCh.length ? `${weakCh.map(ch => t(ch, 'hi')).join(' और ')} की घर पर थोड़ी प्रैक्टिस करवा दीजिए।` : '',
        remark ? remark : '',
        `धन्यवाद,`,
        `कक्षा ${paper.meta.classLevel}-${CLASS.section}, ${paper.meta.school}`,
      ].filter(Boolean).join('\n')
    }
    return [
      `Namaste,`,
      `${first} scored ${fmt(got)} out of ${max} in the ${subj.en} ${exam}${when}.`,
      strongCh.length ? `${first} did very well in ${strongCh.map(ch => t(ch, 'en')).join(' and ')}.` : '',
      weakCh.length ? `Some practice at home on ${weakCh.map(ch => t(ch, 'en')).join(' and ')} would help.` : '',
      remark ? remark : '',
      `Thank you,`,
      `Class ${paper.meta.classLevel}-${CLASS.section}, ${paper.meta.school}`,
    ].filter(Boolean).join('\n')
  }, [paper, ms, roll, name, lang, remark])
  const [copied, setCopied] = useState(false)
  if (!msg) return null
  return (
    <div className="parent-msg" role="dialog" aria-label={`Message for ${name}'s parent`}>
      <div className="parent-head">
        <b>Message for {name.split(' ')[0]}’s parent</b>
        <div className="seg" role="group" aria-label="Language">
          <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिंदी</button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
        </div>
      </div>
      <label className="field">
        <span>Your note, in your own words. Click and dictate with Wispr Flow.</span>
        <textarea value={remark} onChange={e => onRemark(roll, e.target.value)} rows={2} placeholder={lang === 'hi' ? 'जैसे: क्लास में ध्यान देती है, बस लिखने की स्पीड बढ़ानी है।' : 'For example: Attentive in class, just needs to write a little faster.'} />
      </label>
      <pre className="parent-preview">{msg}</pre>
      <div className="parent-foot">
        <button className="btn quiet" onClick={onClose}>Close</button>
        <button className="btn quiet" onClick={() => { navigator.clipboard?.writeText(msg).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}>{copied ? 'Copied' : 'Copy'}</button>
        <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
      </div>
    </div>
  )
}

/** The class result in a few lines, for the principal or the staff group. Built from saved copies only. */
export function PrincipalSummary({ paper, ms }: { paper: Paper; ms: MarksState }) {
  const [open, setOpen] = useState(false)
  const [lang, setLang] = useState<'en' | 'hi'>('en')
  const [copied, setCopied] = useState(false)
  const sum = useMemo(() => classSummary(ms, paper), [ms, paper])
  const text = useMemo(() => {
    if (!sum) return ''
    const cls = `${paper.meta.classLevel}-${CLASS.section}`
    const exam = paper.meta.titleEdited ? paper.meta.title : (lang === 'hi' ? 'यूनिट टेस्ट' : paper.meta.title)
    const subj = paper.meta.subjectLabel[lang]
    const grades = sum.grades.map(g => `${g.g}: ${g.count}`).join(', ')
    const ch = (n: number) => chapterTitle(n)?.[lang] ?? (lang === 'hi' ? `चैप्टर ${n}` : `chapter ${n}`)
    const weak = sum.weak.map(w => lang === 'hi' ? `Q${w.n} (${ch(w.chapter)}, ${Math.round(w.pct)}%)` : `Q${w.n} (${ch(w.chapter)}, ${Math.round(w.pct)}%)`).join(lang === 'hi' ? ' और ' : ' and ')
    const help = sum.needHelp.map(r => `${r.name} (${fmt(r.total)})`).join(', ')
    if (lang === 'hi') return [
      `कक्षा ${cls}, ${subj} ${exam}${paper.meta.date ? ` (${paper.meta.date})` : ''}: परिणाम`,
      `${sum.of} में से ${sum.saved} कॉपियाँ जाँची गईं। औसत ${sum.max} में से ${fmt(Math.round(sum.avg * 10) / 10)}।`,
      `पास (${PASS_PCT}% या अधिक): ${sum.saved} में से ${sum.passed}।`,
      `सबसे अधिक: ${sum.high.name}, ${fmt(sum.high.total)}। सबसे कम: ${sum.low.name}, ${fmt(sum.low.total)}।`,
      `ग्रेड: ${grades}।`,
      weak ? `बच्चों को सबसे कठिन लगे: ${weak}। इन्हें दोबारा करवाया जाएगा।` : '',
      help ? `अतिरिक्त मदद की ज़रूरत: ${help}।` : '',
      `${paper.meta.school}`,
    ].filter(Boolean).join('\n')
    return [
      `Class ${cls}, ${subj} ${exam}${paper.meta.date ? ` (${paper.meta.date})` : ''}: result`,
      `${sum.saved} of ${sum.of} copies checked. Average ${fmt(Math.round(sum.avg * 10) / 10)} out of ${sum.max}.`,
      `Passed (${PASS_PCT}% or more): ${sum.passed} of ${sum.saved}.`,
      `Highest: ${sum.high.name}, ${fmt(sum.high.total)}. Lowest: ${sum.low.name}, ${fmt(sum.low.total)}.`,
      `Grades: ${grades}.`,
      weak ? `Hardest for the class: ${weak}. These will be revised in class.` : '',
      help ? `Need extra help: ${help}.` : '',
      `${paper.meta.school}`,
    ].filter(Boolean).join('\n')
  }, [sum, paper, lang])
  if (!sum) return null
  return (
    <section className="summary-card" aria-label="Class summary">
      <div className="summary-top">
        <div className="summary-figs">
          <span><b className="tnum">{fmt(Math.round(sum.avg * 10) / 10)}</b> average of {sum.max}</span>
          <span><b className="tnum">{sum.passed}/{sum.saved}</b> passed</span>
          <span className="grades" aria-label="Grades">{sum.grades.map(g => <i key={g.g}>{g.g} <b className="tnum">{g.count}</b></i>)}</span>
        </div>
        {!open && <button className="btn quiet" onClick={() => setOpen(true)}>Summary for the principal</button>}
      </div>
      {open && (
        <div className="parent-msg">
          <div className="parent-head">
            <b>Result summary, ready to send</b>
            <div className="seg" role="group" aria-label="Language">
              <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिंदी</button>
              <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
            </div>
          </div>
          <pre className="parent-preview">{text}</pre>
          <div className="parent-foot">
            <button className="btn quiet" onClick={() => setOpen(false)}>Close</button>
            <button className="btn quiet" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}>{copied ? 'Copied' : 'Copy'}</button>
            <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          </div>
        </div>
      )}
    </section>
  )
}
