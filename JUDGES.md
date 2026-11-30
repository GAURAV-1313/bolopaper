# BoloPaper in 3 minutes

Start it with `docker compose up --build`, then open http://localhost:8787/#/app. Use Chrome or Edge for the mic.

- **To speak:** tap the orb (Panna, the notebook mascot) or press Space. Recording stops by itself when you pause.
- **To type instead:** tap **Type** in the dock. Wispr Flow works there too: the box sends on its own when Flow pastes a sentence.
- **Keys are optional.** With no keys, steps 1 to 5 work with browser speech. Steps 6 and 7 need `OPENAI_API_KEY` (and optionally `OPENROUTER_API_KEY`) in `.env`; see the README.

## 1. Make a paper (about 40 s)

Say: **Class 8 science, chapter 5 aur 6, 2 mcq 2 short 1 numerical, Hindi aur English dono**

Look for:
- The paper slides in on the right.
- The reply is spoken in Hindi, because the request was in Hinglish. You can pin replies to English in **Settings**.
- The line above the paper says where the questions came from and that the total is added by code.

Try the set-up one step at a time instead. Say just **chapter 5 aur 6 se**. The step bar moves to "Pattern" and BoloPaper asks for it.

With the LLM key set, say it loosely instead: **Force wale chapter ka chhota sa test chahiye, 15 marks ka**. It works out the chapter and suggests a pattern.

## 2. Change it by voice (about 40 s)

Say: **Q3 ko chapter 6 ka numerical bana do**

Look for:
- Q3 is struck through in red, and the new question is written under it.
- A red banner says the change is not saved yet.
- The reply gives the new total and asks "Keep it?".

Say **haan** to keep it. Say **undo** to go back. Also try **Make Q2 easier**, **Q5 hatao** and **Kya badla?**

With the LLM key set, say two changes at once: **Doosra sawaal aasan kar do aur last wala hata do**. Both show as one red-pen change with one "haan".

## 3. Print (about 20 s)

Open **Print ▾**. Choose the question paper (with name and roll number lines), the answer key (answers and step marks), or the marksheet.

## 4. Marks by voice (about 60 s)

Say: **marks entry**, then **Roll 1, Q1 ek, Q2 zero, Q3 do, Q4 dedh, Q5 terah**

Look for:
- Q5 has a maximum of 3, so BoloPaper asks "3 or 13?" instead of saving.
- Say **3**. It reads back the total and asks before saving. Say **haan**.
- On the next copy, say **ek ek do do teen**, then **copy pe 12 likha hai**. It warns that the copy says 12 but the questions add up to 9.

Then say **class report** to hear the class average and the weakest questions.

## 5. The record (about 20 s)

Open **Marks record** under the marksheet. Each saved copy shows:
- the words the teacher said;
- the time;
- a fingerprint linked to the copy before it.

"Saved without the teacher's yes" stays at 0. The landing page (`/`) has a button that changes a saved mark behind the teacher's back, so you can watch the record catch it.

## 6. Another subject (about 30 s, needs the LLM key)

Tap **Paper**, say **new paper**, then: **Class 6 social science, chapter 1, 5 MCQ aur 2 short, dono bhasha mein**

Look for:
- "Writing questions…" for 10 to 20 seconds the first time. The questions are then stored under `corpus/`, so the same request is instant afterwards.
- The paper header shows the new class and subject.
- The line above the paper says the questions were written by AI and need review.

## 7. Check a copy from a photo (about 40 s, needs an LLM key)

Go to **Marks** and click **Check a photo of this copy**. Upload a photo of a handwritten answer sheet for the paper on screen.

Look for:
- Suggested marks for each question, with a one-line reason such as "Subtraction correct, direction wrong".
- BoloPaper reads back the total and asks before saving.
- Say a correction, for example **Q4 dedh**. The list shows the old mark struck through and "changed by you". Say **haan** to save.

## What is not real yet

- The hand-written bank (CBSE Class 8 Science, chapters 4–6) was written for this demo. AI-written questions for other subjects are unreviewed.
- The class roster is made up.
- Marks from a photo are suggestions. They were tested on clean sample sheets, not on real classroom handwriting.
