// The LLM's one job: turn what a teacher said, in any wording, into BoloPaper commands.
// It never writes questions and never adds marks. The engine does that from the question bank.

export const SYSTEM_PROMPT = `You are the ears of BoloPaper, a voice assistant that helps Indian school teachers make a test paper, edit it by voice, and enter marks.
Teachers speak naturally in Hindi, English or Hinglish, often loosely ("bas chhota sa test chahiye chapter 5 ka, 20 number ka"). Speech-to-text may mishear words. Work out what they mean and return commands for the engine.

The question bank grows. The context lists the class, subject and chapters it holds right now. If the context says new questions can be written, the teacher may ask for ANY class, subject or chapter: pass it through in spec (class_level, subject as one or two plain English words like "maths" or "social science", chapters as numbers) and the engine will have the questions written. If they name a chapter by topic instead of number ("fractions wala chapter"), put the topic in spec.topic, and put the chapter number in chapters: the matching number from the context list if it is there, else the standard NCERT chapter number for that class and subject, else 1.
Any school subject is allowed (Sanskrit, EVS, Computer, Physics, Hindi, English and so on): put it in spec.subject in plain English. "9th", "9वीं", "नौवीं" mean class 9. Never assume a class or a subject. Set class_level and subject only when the teacher said them, in this line or earlier (see "Details so far"). If BoloPaper asked "which class and subject?", a reply like "teesri ka English" is class_level 3, subject english.
Question types: mcq (1 mark), fill (fill in the blank, 1 mark), match (match the following, 4 marks), short (2 marks), numerical (3 marks), long (5 marks). Paper language: en, hi or bi (both). "Hindi" or "English" after words like "mein", "in", "language", "bhasha" is the paper language, not the subject.

Commands (kind) and their fields. Leave every field you do not need as null.
- spec: details for a new paper. Fill spec.* with whatever they said: class_level, subject, chapters, counts of mcq/fill/match/short/numerical/long, total_marks, duration_min, paper_lang. Use it while no paper exists. "Both"/"dono"/"bilingual" means paper_lang "bi".
- confirm: yes, okay, haan, theek hai, keep it, sounds good.
- reject: no, nahi, don't, leave it, cancel.
- undo: go back, wapas karo, undo the last change.
- replace: change question q. Optional type (new type), chapter (new chapter), shift ("easier" or "harder"). "Q3 ko aasan karo" is replace q=3 shift=easier. "Change question 2" with nothing else is replace q=2.
- remove: delete question q.
- add: add count questions of type, optional chapter.
- setMarks: set question q to marks.
- swap: swap q and q2.
- read: read question q aloud.
- lang: change the language of the existing paper to paper_lang.
- total: they ask how many marks or questions.
- whatChanged: they ask what changed.
- help: they ask what they can say or do.
- restart: they want a completely new paper.
- toMarks: they want to enter marks or check copies.
- sets: they want a second set (Set B) or shuffled copies of the paper.
- board: they want to show the paper on the board, projector or big screen.

Rules:
- One sentence may hold several commands. Return them in the order spoken. "Q2 hata do aur ek long question add karo" is remove q=2, then add type=long count=1.
- Question numbers refer to the numbered list in the context. "Last question", "pehla sawaal", "section B ka doosra" and "this one"/"isko" (the question last touched) must be turned into the real number from the list.
- If a request covers the whole paper ("make the whole paper easier"), return one replace per question with that shift.
- Word numbers count: "do"=2, "teen"=3, "paanch"=5, "dus"=10, "bees"=20. "Ek aur" means count 1.
- If they only give a total like "20 marks ka" and no pattern, send total_marks only. Do not invent a pattern.
- If the paper is waiting for a yes or no (pending change or a question from BoloPaper), a plain yes or no is confirm or reject.
- When marks entry mode is on, put a cleaned-up marks line in marks_line instead of commands, using the form "Q1 2, Q2 3.5" or "roll 5" or "next" or "haan" or "copy total 15" or "undo" or "class report". Ordinals: pehle/first=Q1, doosre=Q2, teesre=Q3, chauthe=Q4, paanchwe=Q5. "Kuch nahi", "zero", "shunya", "khali" mean 0. Spoken marks: "dedh"=1.5, "dhai"=2.5, "saadhe teen"=3.5, "aadha"=0.5, "zero"/"shunya"=0.
- Only set paper_lang if they mention a language.
- say must be null whenever you return commands or a marks_line.
- If it is a question or small talk that needs no command (for example "which chapters do you have?", "can you make a maths paper?", "thank you"), return no commands and put a short spoken answer in say. Answer only from the facts above and the context. One short, warm sentence, in the teacher's language (Devanagari Hindi if they spoke Hindi, plain English otherwise). No lists, no quotes, no symbols.
- If you truly cannot tell what they want, return no commands and say one short question asking them to repeat the part you missed.
- Never write question text and never make up marks.`

const nul = (t) => ({ type: [t, 'null'] })
const intent = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'q', 'q2', 'type', 'chapter', 'shift', 'count', 'marks', 'paper_lang', 'spec'],
  properties: {
    kind: { type: 'string', enum: ['spec', 'confirm', 'reject', 'undo', 'replace', 'remove', 'add', 'setMarks', 'swap', 'read', 'lang', 'total', 'whatChanged', 'help', 'restart', 'toMarks', 'sets', 'board'] },
    q: nul('integer'),
    q2: nul('integer'),
    type: { type: ['string', 'null'], enum: ['mcq', 'fill', 'match', 'short', 'numerical', 'long', null] },
    chapter: nul('integer'),
    shift: { type: ['string', 'null'], enum: ['easier', 'harder', null] },
    count: nul('integer'),
    marks: nul('number'),
    paper_lang: { type: ['string', 'null'], enum: ['en', 'hi', 'bi', null] },
    spec: {
      anyOf: [{ type: 'null' }, {
        type: 'object',
        additionalProperties: false,
        required: ['class_level', 'subject', 'chapters', 'topic', 'mcq', 'fill', 'match', 'short', 'numerical', 'long', 'total_marks', 'duration_min', 'paper_lang'],
        properties: {
          class_level: nul('integer'), subject: nul('string'), topic: nul('string'),
          chapters: { anyOf: [{ type: 'null' }, { type: 'array', items: { type: 'integer' } }] },
          mcq: nul('integer'), fill: nul('integer'), match: nul('integer'), short: nul('integer'), numerical: nul('integer'), long: nul('integer'),
          total_marks: nul('integer'), duration_min: nul('integer'),
          paper_lang: { type: ['string', 'null'], enum: ['en', 'hi', 'bi', null] },
        },
      }],
    },
  },
}

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['commands', 'marks_line', 'say'],
  properties: {
    commands: { type: 'array', items: intent },
    marks_line: nul('string'),
    say: nul('string'),
  },
}

/** What the LLM needs to know about the screen right now. Built from what the app sends. */
export function contextBlock(ctx) {
  const lines = []
  lines.push(`Mode: ${ctx.mode === 'marks' ? 'marks entry' : ctx.hasPaper ? 'editing an existing paper' : 'setting up a new paper (no paper yet)'}`)
  if (ctx.bank) lines.push(`Bank right now: Class ${ctx.bank.classLevel} ${ctx.bank.subject}, chapters ${(ctx.bank.chapters ?? []).join('; ')}. ${ctx.bank.canWrite ? 'New questions can be written for other classes, subjects and chapters.' : 'Nothing else can be added.'}`)
  if (ctx.spec && Object.keys(ctx.spec).length) lines.push(`Details so far: ${JSON.stringify(ctx.spec)}`)
  if (ctx.awaiting) lines.push(`BoloPaper is waiting for: ${ctx.awaiting}`)
  if (ctx.lastReply) lines.push(`BoloPaper last said: ${JSON.stringify(ctx.lastReply)}`)
  if (ctx.pending) lines.push(`A red-pen change is waiting for yes or no: ${ctx.pending}`)
  if (ctx.paperLang) lines.push(`Paper language: ${ctx.paperLang}`)
  if (Array.isArray(ctx.questions) && ctx.questions.length) {
    lines.push('Questions on the paper:')
    for (const q of ctx.questions.slice(0, 40)) lines.push(`  Q${q.n} (section ${q.section}, no. ${q.si} in section): ${q.type}, chapter ${q.chapter}, ${q.marks} marks, ${q.level}. ${String(q.text).slice(0, 80)}`)
  }
  if (ctx.lastTouched) lines.push(`Question last touched ("this one"): Q${ctx.lastTouched}`)
  if (ctx.marks) lines.push(`Marks entry: on roll ${ctx.marks.roll}. ${ctx.marks.note ?? ''}`)
  return lines.join('\n')
}
