# UI research used in BoloPaper

The research comes from our Hack-a-sol 5.0 notes, which explored Pinterest, Mobbin, Dribbble, Behance and live product sites:
- `ui_research.md`
- `ui_pinterest_refs.md`
- `ui_mobbin_flows.md`
- `landing_page_research.md`
- `landing_hero_inspection.md`

Only the **patterns** they found are used here. BoloPaper keeps its own look throughout: chalkboard assistant, white exam paper, teacher's red pen, Mukta and Noto Serif. No code, colours, fonts or assets come from that project.

| Pattern seen in the research | Source in the notes | What it became in BoloPaper |
|---|---|---|
| Scope chips inside the composer, not on a settings page ("Last week ˄") | Mobbin 5a Granola; 5b NotebookLM; 5c Perplexity | "I speak" and "Replies in" chips sit inside the command box |
| Step header with a progress bar ("Step 3 of 3", done steps greyed) | Mobbin 4a Rox | Paper set-up shows "Step 2 of 4", with Chapters ✓, Pattern, Language and Paper |
| "Viewing: … / Back to latest" banner for an unsaved or past state | Mobbin 5d Lovable | A red-pen banner across the paper whenever a change waits for "haan", with Keep and Drop |
| Provenance line above every answer ("From 32 articles · 12:34") | Mobbin 1b ChatGPT; Dribbble "Citation Highlights" | A line above the paper: version, questions, chapters, "from the demo question bank", "total added by code" |
| Live counting card ("29 sources" + progress bar) | Mobbin 4c ChatGPT deep research | Marks progress: "5 of 12 copies saved", with a bar |
| Per-row ✓ / ⚠ with a footer count | Mobbin 3d HubSpot import | Copy card footer: "4 of 5 marked · 1 to check", plus written-total ✓ or ⚠ |
| Audit row grammar "actor verb object · time" | Mobbin 6e Discord audit log; Pinterest #5 Activity Timeline | Marks record rows read "You saved roll 3: 12 / 15 · 10:42 · you said 'haan'" |
| Empty state: line drawing, specific two lines, one action | Pinterest #14 "No data yet" cabinet; Mobbin 3b, 3c | An empty paper shows a blank sheet drawing, a specific line, and one "Start speaking" button |
| Honest "couldn't find", with where it looked and what would help | Mobbin 3a Intercom Copilot | Unknown commands get "Try one of these" chips matched to the current step |
| Status never by colour alone: icon + label + colour | ui_research Q4 (WCAG 2.1 AA, GIGW 3.0) | Saved, waiting and mismatch states each carry a word and a mark, not just a colour |
| Prominent language switch; bilingual; Devanagari fonts tested | ui_research Q4 (GIGW 3.0) | Language chips in the composer; replies follow the teacher; Noto Serif Devanagari on the paper |
| Serif for source text, sans for UI chrome | Pinterest "Typography observed"; Mobbin 2a Perplexity | The exam paper is in serif; everything around it is in Mukta |
| "Paper + one red highlight", boxed numbered steps joined by arrows | Pinterest #16 "build contract" sheet | The landing's "how it works" strip, with red pen as the one accent |
| Sans headline + italic serif second line | Pinterest #8 Beamline; LandingAI (landing_hero_inspection) | Landing headline in Mukta, second line in Noto Serif italic |
| Section order: hero → proof → how it works → capabilities → numbers → trust → CTA | landing_page_research §2 (Harvey, Crimson, Linear, Aequa) | Landing section order |
| Stat row directly under the hero CTA | landing_page_research ref 7 Aequa | Four honest numbers under the hero |
| Differentiator sentence ("Most X… we…") | landing_page_research ref 5 Crimson | "Most paper generators hand you a PDF. BoloPaper talks it through with you, and changes nothing until you say haan." |
| Product shown framed, not a stock photo | landing_page_research refs 1 (Harvey) and 8 (Clause) | The hero shows the real app engine playing a short scripted conversation |
| Avoid dark neon, 3D orbs, glass, gradients | Pinterest "anti-palette"; ui_research E | None used |
| Print or export on every view | ui_research Q4 | Print menu: question paper, answer key, marksheet; CSV export |
| Reduced motion respected; hover becomes tap on touch | ui_research Q4 | `prefers-reduced-motion` turns animations off; no hover-only controls |
