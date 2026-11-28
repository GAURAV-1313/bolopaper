# BoloPaper

**Say the test. Print the paper.**

BoloPaper is a two-way voice assistant for school teachers in India. A teacher can speak in Hindi, Hinglish or English. Here is what it does:

1. **Builds the paper.** The teacher says the class, chapters and pattern. BoloPaper builds a question paper and reads it back.
2. **Changes the paper by voice.** The teacher names any question to change. The change appears in red pen and is saved only when she says "haan".
3. **Prints.** It prints the paper, the answer key and the marksheet.
4. **Enters marks by voice.** The teacher holds each checked copy and says the marks. BoloPaper checks every mark against the question's maximum and against the total written on the copy. It reads the total back before saving.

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

**Optional key.** Copy `.env.example` to `.env` and set `SARVAM_API_KEY` to use Sarvam speech-to-text.
- The key stays on the server.
- Without it, the top bar says "Speech: browser (Sarvam key not set)", and the mic uses the browser's own speech recognition (Chrome or Edge).
- Typing and Wispr Flow always work.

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
| `class report` | Reads out the class average and the weakest questions |

## How it works

- **Understanding speech text.** A rule-based parser reads Hindi, Hinglish and English (`src/engine/normalize.ts`, `parse.ts`, `marks.ts`). It understands numbers like "saadhe teen" (3.5), "dedh" (1.5) and "terah" (13). It also knows when "do" means 2 and when it means "do it". No language model is involved, so the same words always give the same result.
- **The paper is data.** Questions come from a fixed bank: 40 bilingual questions, CBSE Class 8 Science, chapters 4 to 6, in `src/data/bank.ts`.
  - Numbering, sections and totals are computed in code.
  - Every edit is a pure function that returns the new paper and what changed.
  - Edits wait for "haan" unless the teacher turns that off.
- **The marks record.** Each saved copy keeps the teacher's exact words and a fingerprint (FNV-1a) linked to the copy before it. A later change to any saved mark shows up as a broken link.
- **Speech out.** Replies are spoken with the browser's voices, in the language the teacher is using.
- **Server** (`server/server.mjs`). Node built-ins only. It serves the app, reports which keys are set, and forwards recorded audio to Sarvam when a key is set.

About 4,000 lines of our own code, with 39 unit tests (`npm test`).

## Dependencies, and what happens if they cost money or stop

| Dependency | Used for | If it costs money or stops |
|---|---|---|
| Browser speech recognition (Chrome/Edge) | Mic input when no key is set | Teachers type, or use Wispr Flow, which types into the command box. Sarvam is the paid alternative. |
| Browser speech synthesis | Spoken replies | Replies are still shown on screen. Voice replies can be switched off. |
| Sarvam speech-to-text (optional) | Better Hindi and Hinglish recognition | Optional. With no key or no credit, the app falls back to browser speech. |
| Google Fonts (Mukta, Noto Serif, Noto Serif Devanagari) | Typography | System fonts are used instead. |
| React, Vite, TypeScript | Building the app | Open source, MIT/Apache licensed. |

There is no database and no account. Nothing leaves the browser except, when a key is set, the audio clip sent to Sarvam for transcription.

## Limits, said plainly

- The question bank was written for this demo and still needs a teacher's review.
- BoloPaper does not read handwriting: you say the marks, and it checks and records them.
- Papers and marks live in the open browser tab. Reloading clears them. Saving between sessions is not built yet.
- The Sarvam path is written against Sarvam's documented API but has not been tested with a live key yet.

## UI research

The interface uses patterns found in our earlier UI research on Pinterest, Mobbin, Dribbble and live product sites. [RESEARCH-USED.md](RESEARCH-USED.md) maps each pattern to where it appears in BoloPaper.

## How we used Wispr Flow to build

_To be written by the team: what was dictated with Flow, and how._
