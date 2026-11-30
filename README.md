# VoiTest

**Say the test. Print the paper.**

VoiTest is a two-way voice assistant for school teachers in India. A teacher can speak in Hindi, Hinglish or English. Here is what it does:

1. **Builds the paper.** The teacher says the class, chapters and pattern. VoiTest builds a question paper and reads it back.
2. **Changes the paper by voice.** The teacher names any question to change. The change appears in red pen and is saved only when she says "haan".
3. **Prints.** It prints the paper, the answer key and the marksheet.
4. **Enters marks by voice.** The teacher holds each checked copy and says the marks. VoiTest checks every mark against the question's maximum and against the total written on the copy. It reads the total back before saving.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, Round 2.

## Run it

**With Docker** (one command, no keys needed):

```bash
docker compose up --build
```

Then open http://localhost:8787. The landing page is at `/`, and the app is at `/#/app`.

**Without Docker** (Node 20 or newer):

```bash
npm install
npm start
```

`npm start` builds the app and starts the server on port 8787. For development, run `npm run dev` (port 5173). Add `npm run server` in a second terminal if you want the optional speech service.

**Optional keys.** Copy `.env.example` to `.env`. The server reads it at start. Keys stay on the server.
- `SARVAM_API_KEY` turns on Sarvam speech-to-text (`saaras:v4`) and Sarvam's voice for replies (`bulbul:v3`). Recording stops by itself when you pause.
- `OPENAI_API_KEY` lets a small model (`gpt-5.4-mini`) read loosely worded lines that the rules cannot follow, such as "force wale chapter ka chhota sa test".
- Without keys, the mic uses the browser's own speech recognition (Chrome or Edge), replies use the browser's voices, and only the rules read what you say.
- Typing and Wispr Flow always work.
- **Spending caps.** The server counts seconds heard, characters spoken and LLM calls in `.cache/usage.json`, and stops calling a service at its cap (`CAP_STT_SECONDS`, `CAP_TTS_CHARS`, `CAP_LLM_CALLS`). Spoken replies are cached on disk, so a repeated reply is free.

## Try these

See [JUDGES.md](JUDGES.md) for a 3-minute walkthrough. Sample printouts made by the app are in [samples/](samples): the question paper, the answer key and the marksheet. Some lines to say or type in the app:

| Say | What happens |
|---|---|
| `Class 8 science, chapter 5 aur 6, 2 mcq 2 short 1 numerical, Hindi aur English dono` | Builds a 5-question bilingual paper and reads it back |
| `कक्षा 8 विज्ञान, अध्याय 4 और 6, 5 MCQ, 3 लघु, 1 दीर्घ, हिंदी में` | The same, in Devanagari, with a Hindi paper |
| `Q3 ko chapter 6 ka numerical bana do` | Strikes out Q3 in red pen, writes the new question under it, and asks "Keep it?" |
| `haan` / `nahi` / `undo` | Keeps the change, drops it, or goes back one step |
| `Marks entry` | Opens marks for class 8-B (12 made-up students) |
| `Roll 1, Q1 ek, Q2 zero, Q3 do, Q4 dedh, Q5 terah` | Asks "Q5: did you say 3 or 13? Its maximum is 3." |
| `copy pe 9 likha hai` | Checks the total written on the copy against the questions |
| `Chapter 5, 4 MCQ, 3 fill in the blanks, 1 match the following` | Fill in the blanks and match the following get their own sections; the match columns are shuffled and never line up |
| `My own question: Why do we slip on a wet floor? 2 marks` | Adds the teacher's own question in red pen (a natural fit for Wispr Flow dictation) and stores it in the bank for later papers |
| `Set B banao` | Points to Set B in the Print menu: same questions, another order, MCQ options shuffled. Set A and Set B also print side by side on one sheet, half A4 each |
| `board pe dikhao` | Shows the paper one question at a time, large, for a projector or smart board, with the answer on A and read-aloud |
| `class report` | Reads out the class average, how many passed, A grades and the weakest questions |

In marks, the marksheet shows CBSE-style grades (A1 to E2, 33% to pass), "Summary for the principal" drafts the class result for WhatsApp, and "Check many copies" takes several photos at once and checks each when its roll comes up.

## How it works

- **Understanding speech text.** A rule-based parser reads Hindi, Hinglish and English (`src/engine/normalize.ts`, `parse.ts`, `marks.ts`). It understands numbers like "saadhe teen" (3.5), "dedh" (1.5) and "terah" (13). It also knows when "do" means 2 and when it means "do it". The rules go first, so the same clear words always give the same result at no cost.
- **Loose speech (optional LLM).** When the rules cannot follow a line, the server asks a small model to turn it into engine commands (`server/understand.mjs`, `src/voice/understand.ts`). The model only translates words into commands such as "remove Q7" or "add 1 numerical". It never writes a question and never adds marks. Several changes in one sentence become one red-pen change.
- **The paper is data.** Questions come from a fixed bank: 40 bilingual questions, CBSE Class 8 Science, chapters 4 to 6, in `src/data/bank.ts`.
  - Numbering, sections and totals are computed in code.
  - Every edit is a pure function that returns the new paper and what changed.
  - Edits wait for "haan" unless the teacher turns that off.
- **A bank that grows (optional LLM).** Ask for a class, subject or chapter the bank does not hold, such as "Class 6 social science, chapter 1", and the server has the model write a small set of bilingual questions with answers and step marks (`server/corpus.mjs`). They are checked for shape (four options, marks that add up), saved under `corpus/`, and reused from then on, so nothing is written or paid for twice. The paper says how many of its questions were written by AI and asks the teacher to review them. Without a key the app uses the bank it has and says so.
- **Checking from a photo (optional LLM).** In marks entry, upload a photo of a student's answer sheet. A vision model reads the handwriting and suggests marks for each question against the answer key and step marks, with a one-line reason (`server/server.mjs`, `src/voice/evaluate.ts`). The suggestions go through the same marks engine as spoken marks, so they are clamped to each question's maximum and nothing is saved until the teacher says "haan". The teacher corrects any mark by voice ("Q4 dedh") and the list shows what was changed. With `OPENROUTER_API_KEY` set it uses a cheaper vision model (`google/gemma-4-26b-a4b-it` by default) and falls back to the OpenAI model. Capped at 100 photos by default (`CAP_EVAL_SHEETS`).
- **The marks record.** Each saved copy keeps the teacher's exact words and a fingerprint (FNV-1a) linked to the copy before it. A later change to any saved mark shows up as a broken link.
- **Conversation, not a form.** Replies acknowledge what was said and ask one thing at a time. If an answer does not fit, VoiTest does not repeat the question: the second time it picks a sensible default, says what it chose, and moves on. “Aap hi decide karo” / “you decide” fills in whatever is missing.
- **Work is kept.** The paper, its history, every mark and the record are saved in the browser and come back after a reload or a dead battery. Settings → Start fresh clears them.
- **The teacher's own class.** Paste or dictate the class list and section in the Marks tab; the paper header (school, exam name, date) is editable on the paper itself.
- **Parents.** After a copy is saved, VoiTest drafts a short Hindi or English WhatsApp message with the marks, what the child did well, what to practise, and the teacher's own note.
- **Speech out.** Replies are spoken in the language the teacher is using, with Sarvam's voice when a key is set and the browser's voices otherwise.
- **Voice-first screen.** A tap-to-talk orb with Panna, the page mascot, shows listening, thinking and speaking. The last line you said and the reply appear as captions. Typing and the full conversation are one tap away.
- **Server** (`server/server.mjs`). Node built-ins only. It serves the app, reports which keys are set, forwards recorded audio and reply text to Sarvam, and forwards unclear lines to the LLM, each only when its key is set.

About 4,000 lines of our own code, with 49 unit tests (`npm test`).

## Dependencies, and what happens if they cost money or stop

| Dependency | Used for | If it costs money or stops |
|---|---|---|
| Browser speech recognition (Chrome/Edge) | Mic input when no key is set | Teachers type, or use Wispr Flow, which types into the command box. Sarvam is the paid alternative. |
| Browser speech synthesis | Spoken replies | Replies are still shown on screen. Voice replies can be switched off. |
| Sarvam speech-to-text and voice (optional) | Better Hindi and Hinglish recognition, and a natural Indian voice | Optional. With no key, no credit, or at the spending cap, the app falls back to browser speech. |
| OpenAI `gpt-5.4-mini` (optional) | Reading loosely worded lines the rules miss | Optional. With no key or at the cap, the rule-based parser handles everything it can and asks you to rephrase the rest. |
| Google Fonts (Mukta, Noto Serif, Noto Serif Devanagari) | Typography | System fonts are used instead. |
| React, Vite, TypeScript | Building the app | Open source, MIT/Apache licensed. |

There is no database and no account. Nothing leaves the browser except, when keys are set: the audio clip and reply text sent to Sarvam, and an unclear line (with the paper's question list, no student data) sent to the LLM.

## Limits, said plainly

- The hand-written bank and every AI-written question still need a teacher's review. AI-written chapter titles may not match your edition of the book.
- Reading handwriting from a photo is a suggestion, not a verdict. It was tested on one clean sample sheet in English; messy or Hindi handwriting and long answers will be less accurate. The teacher always decides.
- Papers and marks are saved in this browser only. Another device, or clearing the browser, starts empty. There is no account or cloud copy.
- Sarvam speech-to-text and voice were tested with a live key from the command line. The in-browser mic path still needs a test in Chrome.

## UI research

The interface uses patterns found in our earlier UI research on Pinterest, Mobbin, Dribbble and live product sites. [RESEARCH-USED.md](RESEARCH-USED.md) maps each pattern to where it appears in VoiTest.

## Wispr Flow inside VoiTest

Teachers talk all day, so every place in VoiTest where you would type also takes Wispr Flow dictation, in Hindi, Hinglish or English:

| Where | What you dictate | What happens |
|---|---|---|
| The talk box (always open at the bottom) | “Class 7 maths, fractions wala chapter, 20 marks ka paper” | Flow pastes the sentence; VoiTest notices a whole sentence arriving at once and sends it by itself. The line is tagged **via Wispr Flow** on screen and in the conversation. |
| Class list (Marks tab) | “Roll 1 Aman Gupta, roll 2 Riya Sharma, roll 3 Kabir Khan…” | The whole class in one breath. Roll numbers follow the order spoken. |
| Note to a parent (Marks tab, after saving a copy) | “Class mein dhyaan deta hai, bas likhne ki speed badhani hai.” | Your words go into the WhatsApp message with the child’s marks and what to practise. |
| The paper header | “Half-yearly exam”, “12 December” | Click the school name, exam name or date on the paper and dictate the change. |
| Any question on the paper | Click a question and dictate new wording, or highlight it and use **Flow Command Mode**: “make this simpler for class 3”, “translate this to Hindi” | The new words replace the question right on the paper; options, marks and answer stay. The change is saved as a new version (say “undo” to go back), and the conversation shows “Q2 now reads the way you wrote it with Wispr Flow”. The bank’s original is untouched. |
| Your own questions, many at once | “My own questions: 1. What is friction? 2 marks. 2. Define force. 1 mark. 3. Explain how a cyclone forms. 5 marks.” | Flow writes the numbered list; VoiTest splits it into questions, places each in the right section by its marks, and shows them in red pen for one “haan”. Works in Hindi too (“मेरे सवाल: 1. … 2. …”). |
| Summary for the principal, parent notes | Your remark, in your words | Copied into the WhatsApp message as you said it. |

Under the talk box, a meter shows how this session’s instructions came in: **“92% hands-free · 7 spoken · 5 via Wispr Flow · 1 typed”**.

How Flow is detected: Flow types into whatever box has focus, so VoiTest watches how text arrives. A paste, a replacement, or a big insert with almost no keystrokes marks the input as Flow (`onBeforeInput` in `src/components/VoiceStage.tsx` for the talk box, `Words` in `src/components/Paper.tsx` for questions on the paper). Wispr Flow’s public developer API is closed to new customers, so VoiTest works with the Flow desktop app the teacher already has rather than calling an API.

### Flow kit for teachers

Add these to Wispr Flow so it hears classroom words right.

**Dictionary:** MCQ, numerical, numericals, marksheet, answer key, haan, nahi, dedh, dhai, saadhe teen, saadhe chaar, roll number, chapter, unit test, half-yearly, CBSE, NCERT, VoiTest, and your students’ names.

**Snippets** (say the cue, Flow types the text):

| Cue | Expands to |
|---|---|
| “standard pattern” | 5 MCQ, 3 short, 1 numerical, 1 long |
| “twenty marks test” | 20 marks, Hindi aur English dono |
| “my school” | your school’s full name, for the paper header |
| “good work note” | Very good effort in this test. Keep practising at home. |

## How we used Wispr Flow to build

We built most of VoiTest by talking. Our prompts to the coding agent were dictated with Wispr Flow, mostly in Hinglish, the way you would explain a problem to a friend next to you. When something broke, we described the bug out loud instead of typing long messages.

- **Testing with real speech.** We spoke the lines a teacher would say, such as "Q3 ko chapter 6 ka numerical bana do" and "Roll 1, Q5 terah", to check that the parser understands spoken Hinglish and not just neat typed text.
- **Flow's mistakes shaped the product.** Flow once heard our product name as "void test", which taught us that a voice product needs a name that survives speech-to-text. The Flow dictionary above (dedh, saadhe teen, MCQ, haan, marksheet) came from words Flow got wrong at first.
- **Flow inside the app.** Because we worked this way, every text box in VoiTest takes Flow dictation and Command Mode, and the app tags lines that arrive through Flow.

Our Wispr Flow usage on the build machine, 30 Nov 2026:

![Wispr Flow Insights: 551 words dictated at 199 words per minute, 92 fixes made by Flow, 93% of desktop use on AI prompts](docs/wispr-flow-stats.png)
