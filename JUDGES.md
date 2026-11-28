# BoloPaper in 3 minutes

Start it with `docker compose up --build`, then open http://localhost:8787/#/app. Use Chrome or Edge for the mic. You can type every line below instead, or speak it into the box with Wispr Flow: the box sends on its own when Flow pastes a sentence.

## 1. Make a paper (about 40 s)

Say: **Class 8 science, chapter 5 aur 6, 2 mcq 2 short 1 numerical, Hindi aur English dono**

Look for:
- The paper appears on the right.
- The reply is spoken in Hindi, because the request was in Hinglish. You can pin replies to English in the command box.
- The line above the paper says where the questions came from and that the total is added by code.

Try the set-up one step at a time instead. Say just **chapter 5 aur 6 se**. The step bar shows "Step 2 of 4" and asks for the pattern.

## 2. Change it by voice (about 40 s)

Say: **Q3 ko chapter 6 ka numerical bana do**

Look for:
- Q3 is struck through in red, and the new question is written under it.
- A red banner says the change is not saved yet.
- The reply gives the new total and asks "Keep it?".

Say **haan** to keep it. Say **undo** to go back. Also try **Make Q2 easier**, **Q5 hatao** and **Kya badla?**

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

## What is not real yet

- The question bank (CBSE Class 8 Science, chapters 4–6) was written for this demo.
- The class roster is made up.
- BoloPaper does not read handwriting.
