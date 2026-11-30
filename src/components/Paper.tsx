import { useRef } from 'react'
import { TYPE_LABEL, chapterTitle, matchOrder, type QType, type Question } from '../data/bank'
import { numbered, total, type Numbered, type Paper } from '../engine/paper'
import type { Pending } from '../engine/assistant'

const SECTION_HEAD: Record<QType, { en: string; hi: string }> = {
  mcq: { en: 'Multiple choice questions', hi: 'बहुविकल्पीय प्रश्न' },
  fill: { en: 'Fill in the blanks', hi: 'रिक्त स्थान भरिए' },
  match: { en: 'Match the following', hi: 'सही मिलान कीजिए' },
  short: { en: 'Short answer questions', hi: 'लघु उत्तरीय प्रश्न' },
  numerical: { en: 'Numerical questions', hi: 'संख्यात्मक प्रश्न' },
  long: { en: 'Long answer questions', hi: 'दीर्घ उत्तरीय प्रश्न' },
}

export type Reword = (uid: string, lang: 'en' | 'hi', text: string, via: 'flow' | 'typed') => void

/**
 * A question's words, which the teacher can change right on the paper: click and type, dictate with
 * Wispr Flow, or highlight and use Flow's Command Mode ("make this simpler for class 3").
 */
function Words({ value, lang, uid, onReword, className }: { value: string; lang: 'en' | 'hi'; uid: string; onReword?: Reword; className?: string }) {
  const flow = useRef(false)
  const keys = useRef(0) // characters typed by hand while editing
  if (!onReword) return <span lang={lang === 'hi' ? 'hi' : undefined} className={className}>{value}</span>
  return (
    <span
      lang={lang === 'hi' ? 'hi' : undefined} className={`editable qwords ${className ?? ''}`} role="textbox" aria-label="Question wording"
      title="Click to change the wording: type, dictate with Wispr Flow, or highlight and use Flow Command Mode"
      contentEditable suppressContentEditableWarning spellCheck={false}
      onBeforeInput={e => { const ie = e.nativeEvent as InputEvent; if (ie.inputType === 'insertFromPaste' || ie.inputType === 'insertReplacementText' || (ie.inputType === 'insertText' && (ie.data?.length ?? 0) > 8)) flow.current = true }}
      onFocus={() => { flow.current = false; keys.current = 0 }}
      onBlur={e => { const v = e.currentTarget.textContent?.trim() ?? ''; if (v && v !== value) onReword(uid, lang, v, flow.current || keys.current < 3 ? 'flow' : 'typed'); else e.currentTarget.textContent = value }}
      onKeyDown={e => { if (e.key.length === 1 || e.key === 'Backspace') keys.current++; if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLElement).blur() } if (e.key === 'Escape') { e.currentTarget.textContent = value; (e.currentTarget as HTMLElement).blur() } }}
    >{value}</span>
  )
}

function Text({ q, lang, field = 'text', uid, onReword }: { q: Question; lang: Paper['meta']['lang']; field?: 'text' | 'answer'; uid?: string; onReword?: Reword }) {
  const v = q[field]
  const edit = field === 'text' && uid ? onReword : undefined
  if (lang === 'en' || v.en === v.hi) return <Words key={v.en} value={v.en} lang="en" uid={uid ?? ''} onReword={edit} />
  if (lang === 'hi') return <Words key={v.hi} value={v.hi} lang="hi" uid={uid ?? ''} onReword={edit} />
  return (<><Words key={v.hi} value={v.hi} lang="hi" uid={uid ?? ''} onReword={edit} /><Words key={v.en} value={v.en} lang="en" uid={uid ?? ''} onReword={edit} className="tr" /></>)
}

const say = (v: { en: string; hi: string }, lang: Paper['meta']['lang']) =>
  lang === 'en' || v.en === v.hi ? v.en : lang === 'hi' ? v.hi : `${v.hi} / ${v.en}`
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi']

/** Match the following: Column A in order, Column B shuffled (the same way every time for that question). */
function Pairs({ q, lang }: { q: Question; lang: Paper['meta']['lang'] }) {
  if (!q.pairs) return null
  const order = matchOrder(q)
  const head = (en: string, hi: string) => (lang === 'en' ? en : lang === 'hi' ? hi : `${hi} / ${en}`)
  return (
    <table className="pairs">
      <thead><tr><th>{head('Column A', 'स्तंभ A')}</th><th>{head('Column B', 'स्तंभ B')}</th></tr></thead>
      <tbody>
        {q.pairs.map((p, i) => (
          <tr key={i}>
            <td><span className="opt-l">({ROMAN[i]})</span> {say(p.left, lang)}</td>
            <td><span className="opt-l">({String.fromCharCode(97 + i)})</span> {say(q.pairs![order[i]].right, lang)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "(i) → (c), (ii) → (a) …" for the answer key. */
export function matchKey(q: Question): string {
  const order = matchOrder(q)
  return (q.pairs ?? []).map((_, i) => `(${ROMAN[i]}) → (${String.fromCharCode(97 + order.indexOf(i))})`).join(', ')
}

function Options({ q, lang }: { q: Question; lang: Paper['meta']['lang'] }) {
  if (q.pairs) return <Pairs q={q} lang={lang} />
  if (!q.options) return null
  return (
    <ol className="opts">
      {q.options.map((o, i) => (
        <li key={i}><span className="opt-l">({String.fromCharCode(97 + i)})</span>{' '}
          {lang === 'en' ? o.en : lang === 'hi' ? <span lang="hi">{o.hi}</span> : <><span lang="hi">{o.hi}</span> / {o.en}</>}
        </li>
      ))}
    </ol>
  )
}

function Key({ x, lang }: { x: Numbered; lang: Paper['meta']['lang'] }) {
  // A bilingual paper gets a bilingual key: Hindi, then English.
  const t = (v: { en: string; hi: string }) => say(v, lang)
  return (
    <div className="key">
      <div><b>{lang === 'en' ? 'Answer' : lang === 'hi' ? 'उत्तर' : 'उत्तर / Answer'}:</b> {x.q.pairs ? matchKey(x.q) : <>{x.q.answerIndex !== undefined && <>({String.fromCharCode(97 + x.q.answerIndex)}) </>}{t(x.q.answer)}</>}</div>
      {x.q.steps && !x.q.pairs && x.q.type !== 'fill' && (
        <ul className="steps">
          {x.q.steps.map((s, i) => <li key={i}><span>{t(s.text)}</span><span className="step-m">{s.marks}</span></li>)}
        </ul>
      )}
    </div>
  )
}

function QBlock({ x, lang, showKey, mark, onReword }: { x: Numbered; lang: Paper['meta']['lang']; showKey: boolean; mark?: 'touched' | 'struck' | 'new' | 'marks'; onReword?: Reword }) {
  return (
    <li className={`q ${mark ?? ''}`} data-n={x.n}>
      <span className="qn">{x.n}.</span>
      <div className="qbody">
        <div className="qtext"><Text q={x.q} lang={lang} uid={x.item.uid} onReword={mark === 'struck' || mark === 'new' ? undefined : onReword} /></div>
        <Options q={x.q} lang={lang} />
        {showKey && <Key x={x} lang={lang} />}
        <div className="qmeta">Chapter {x.q.chapter}, {x.q.level}{x.q.source === 'teacher' ? ', your own question' : ''}</div>
      </div>
      <span className="qm">{x.item.marks}</span>
    </li>
  )
}

type MetaEdit = Partial<Pick<Paper['meta'], 'school' | 'title' | 'date'>>

/** Text on the paper the teacher can click and change, or dictate into with Wispr Flow. */
function Editable({ value, onSave, label, className }: { value: string; onSave: (v: string) => void; label: string; className?: string }) {
  return (
    <span
      className={`editable ${className ?? ''}`} role="textbox" aria-label={label} title={`${label}: click to change, or dictate with Wispr Flow`}
      contentEditable suppressContentEditableWarning spellCheck={false}
      onBlur={e => { const v = e.currentTarget.textContent?.trim() ?? ''; if (v !== value) onSave(v) }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLElement).blur() } }}
    >{value}</span>
  )
}

export function PaperSheet({ paper, pending, touchedUid, showKey, variant = 'screen', onMeta, onReword }: { paper: Paper; pending?: Pending; touchedUid?: string; showKey: boolean; variant?: 'screen' | 'print' | 'key'; onMeta?: (m: MetaEdit) => void; onReword?: Reword }) {
  const reword = pending ? undefined : onReword // a red-pen change waits for yes first
  const list = numbered(paper)
  const lang = paper.meta.lang
  const L = (en: string, hi: string) => (lang === 'en' ? en : lang === 'hi' ? hi : `${hi} / ${en}`)
  const d = pending?.diff
  const struckUids = new Set((d && (d.kind === 'replace' || d.kind === 'remove') ? d.before! : []).map(b => b.item.uid))
  const replaced = d?.kind === 'replace' ? d.after![0] : undefined
  const added = d?.kind === 'add' ? d.after! : []
  const marksChange = d?.kind === 'setMarks' ? d.after![0] : undefined

  const sections: { letter: string; type: Question['type']; items: Numbered[] }[] = []
  for (const x of list) {
    const s = sections.find(s => s.letter === x.section)
    if (s) s.items.push(x); else sections.push({ letter: x.section, type: x.q.type, items: [x] })
  }
  const tot = total(paper)

  return (
    <article className={`sheet lang-${lang}`} aria-label="Question paper">
      <header className="sheet-head">
        {onMeta
          ? <div className="school"><Editable value={paper.meta.school} label="School name" onSave={v => onMeta({ school: v || paper.meta.school })} /></div>
          : <div className="school">{paper.meta.school}</div>}
        {onMeta
          ? <h1><Editable value={paper.meta.titleEdited ? paper.meta.title : L(paper.meta.title, 'इकाई परीक्षा')} label="Exam name" onSave={v => onMeta({ title: v || paper.meta.title })} /></h1>
          : <h1>{paper.meta.titleEdited ? paper.meta.title : L(paper.meta.title, 'इकाई परीक्षा')}{paper.meta.set && <span className="set-tag">{L(`Set ${paper.meta.set}`, `सेट ${paper.meta.set}`)}</span>}</h1>}
        {(onMeta || paper.meta.date) && (
          <div className="sheet-date">{L('Date', 'दिनांक')}: {onMeta
            ? <Editable value={paper.meta.date ?? ''} label="Exam date" className={paper.meta.date ? '' : 'empty'} onSave={v => onMeta({ date: v })} />
            : paper.meta.date}</div>
        )}
        <div className="sheet-row">
          <span>{L(`Class ${paper.meta.classLevel}`, `कक्षा ${paper.meta.classLevel}`)}</span>
          <span>{L(paper.meta.subjectLabel.en, paper.meta.subjectLabel.hi)}</span>
        </div>
        <div className="sheet-row">
          <span>{L(`Time: ${paper.meta.durationMin} minutes`, `समय: ${paper.meta.durationMin} मिनट`)}</span>
          <span>{L(`Maximum marks: ${tot}`, `पूर्णांक: ${tot}`)}</span>
        </div>
        <div className="chapters">
          {paper.meta.chapters.map(c => <span key={c}>{L(`Ch ${c}: ${chapterTitle(c)?.en}`, `अध्याय ${c}: ${chapterTitle(c)?.hi}`)}</span>)}
        </div>
        {variant === 'print' && (
          <div className="student">
            <span>{L('Name', 'नाम')}:</span><span>{L('Roll no.', 'अनुक्रमांक')}:</span><span>{L('Section', 'वर्ग')}:</span>
          </div>
        )}
        {variant === 'key' && <div className="key-banner">{L("Marking scheme, teacher's copy. Do not hand out.", 'अंक योजना, शिक्षक प्रति। विद्यार्थियों को न दें।')}</div>}
        <ol className="instructions">
          <li>{L('All questions are compulsory.', 'सभी प्रश्न अनिवार्य हैं।')}</li>
          <li>{L('Marks for each question are shown on the right.', 'प्रत्येक प्रश्न के अंक दाईं ओर दिए गए हैं।')}</li>
        </ol>
      </header>

      {sections.map(s => {
        const each = s.items[0].item.marks
        const allSame = s.items.every(i => i.item.marks === each)
        return (
          <section key={s.letter} className="sec">
            <h2>
              <span>{L(`Section ${s.letter}`, `खंड ${s.letter}`)}</span>
              <span className="sec-t">{L(SECTION_HEAD[s.type].en, SECTION_HEAD[s.type].hi)}{allSame ? (s.items.length === 1 ? L(` (${each} mark${each === 1 ? '' : 's'})`, ` (${each} अंक)`) : L(` (${each} mark${each === 1 ? '' : 's'} each)`, ` (प्रत्येक ${each} अंक)`)) : ''}</span>
            </h2>
            <ol className="qs">
              {s.items.map(x => {
                const isStruck = struckUids.has(x.item.uid)
                const isMarks = marksChange?.item.uid === x.item.uid
                const showReplacementHere = replaced && d!.before![0].item.uid === x.item.uid
                return (
                  <div key={x.item.uid} className="qwrap">
                    <QBlock x={isMarks ? { ...x } : x} lang={lang} showKey={showKey} onReword={reword}
                      mark={isStruck ? 'struck' : isMarks ? 'marks' : x.item.uid === touchedUid ? 'touched' : undefined} />
                    {isMarks && <div className="pen-marks" aria-label="New marks">{marksChange!.item.marks}</div>}
                    {showReplacementHere && (
                      <ol className="qs pen-new" start={replaced!.n}>
                        <div className="pen-tag">{L(`New Q${replaced!.n}`, `नया प्रश्न ${replaced!.n}`)}{replaced!.section !== x.section ? L(` (goes to Section ${replaced!.section})`, ` (खंड ${replaced!.section} में जाएगा)`) : ''}</div>
                        <QBlock x={replaced!} lang={lang} showKey={showKey} mark="new" />
                      </ol>
                    )}
                  </div>
                )
              })}
              {added.filter(a => a.q.type === s.type).map(a => (
                <div key={a.item.uid} className="pen-new">
                  <div className="pen-tag">{L('Will be added', 'जोड़ा जाएगा')}</div>
                  <QBlock x={a} lang={lang} showKey={showKey} mark="new" />
                </div>
              ))}
            </ol>
          </section>
        )
      })}
      {added.filter(a => !sections.some(s => s.type === a.q.type)).map(a => (
        <section key={a.item.uid} className="sec">
          <h2><span>{L(`Section ${a.section}`, `खंड ${a.section}`)}</span><span className="sec-t">{L(SECTION_HEAD[a.q.type].en, SECTION_HEAD[a.q.type].hi)}</span></h2>
          <div className="pen-new"><div className="pen-tag">{L('Will be added', 'जोड़ा जाएगा')}</div><QBlock x={a} lang={lang} showKey={showKey} mark="new" /></div>
        </section>
      ))}
      <footer className="sheet-foot"><span>{L('End of paper', 'प्रश्नपत्र समाप्त')}</span><span>Version {paper.version}</span></footer>
    </article>
  )
}

/** Empty paper: a line drawing, a specific line, one action (Pinterest #14 "No data yet"; Mobbin 3b, 3c). */
export function EmptySheet({ onSpeak, canSpeak }: { onSpeak: () => void; canSpeak: boolean }) {
  return (
    <article className="sheet empty" aria-label="No paper yet">
      <div className="empty-lines" aria-hidden />
      <svg className="empty-art" viewBox="0 0 120 96" width="120" height="96" aria-hidden>
        <rect x="30" y="8" width="60" height="80" rx="3" fill="#fff" stroke="currentColor" strokeWidth="1.5" />
        <path d="M40 22h40M40 32h28M40 46h40M40 56h22" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
        <path d="M84 62c8 0 14 5 14 12s-6 12-14 12" fill="none" stroke="#1e1b18" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M90 56c13 1 22 9 22 19s-9 18-22 19" fill="none" stroke="#1e1b18" strokeWidth="1.8" strokeLinecap="round" opacity=".55" />
      </svg>
      <p className="empty-msg">No paper yet. Say the class, chapters and pattern, and it appears here.</p>
      <p className="empty-eg">For example: “Class 5 Maths, chapter 2, 20 marks”</p>
      <p className="empty-act">{canSpeak ? <button className="btn primary lg" onClick={onSpeak}>Start speaking</button> : 'Type it in the box on the left, or use Wispr Flow.'}</p>
    </article>
  )
}

export { TYPE_LABEL }
