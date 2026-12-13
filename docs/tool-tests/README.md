# VeridaPath tools: test pack and results

Sample inputs in `samples/` are fictional (made-up students, colleges and offers) so anyone,
or an agent, can rerun the same tests. Each file says what the output must and must not contain.

| Tool | Sample | How to run |
|---|---|---|
| Activity150 | samples/activity150.txt | veridapath.com/activity150: paste a block, pick the limit, Shorten |
| OfferLetterCompare | samples/offer-letters.txt | veridapath.com/offerlettercompare: Paste text, one college at a time |
| PromptOverlap | samples/promptoverlap.txt | veridapath.com/promptoverlap: Clear all, add 3 universities, Find overlap |
| DeadlineExtract | samples/deadlineextract.txt | veridapath.com/deadlineextract: paste a URL, Find deadlines; compare each date to the page |
| TranscriptCSV | samples/transcript-fictional.pdf (+ .txt source) | veridapath.com/transcriptcsv: upload the PDF |

## Results, 13 Dec 2026 (live site, tested in Chrome)

| Tool | Result | Issues found |
|---|---|---|
| Activity150 | Works when the AI responds. Test A2 (no numbers): both versions kept every fact and added no numbers. | 1) On the first run the page said "AI is unavailable right now, showing trimmed versions" and the "versions" were the original text cut mid-sentence ("...organized weekly build..."). A cut sentence should not be offered as a usable answer: show an error and a retry instead. 2) The page's own before/after example turns "managed a team of 12 volunteer tutors" into "recruited and led 12 tutors": "recruited" is added, against the "without inventing achievements" promise. 3) Minor: "sometimes help with adoption events" became "support adoption events" (drops "sometimes"). |
| OfferLetterCompare | Correct. Halden: net $57,200/yr, 4-year $228,800, worst case $288,800 (= 57,200 + 3 x 77,200). Marlow: year one $16,700, 4-year $96,800 (first-year-only scholarship and grant with no stated renewal counted for year one only). "$132,000 less over 4 years" correct. Loans and work-study never subtracted. | With only ONE offer entered, the compare section already says "These offers cost about the same". It should say "Add a second offer to compare". |
| PromptOverlap | Correct on the built-in sample: 10 prompts, 6 universities, 5 core essays; words from scratch 1,250 vs 2,200 (both sums check). Never two prompts from one school in a group. | The page's rule says prompts "built on a school's own programs, values or motto stay on their own", but Calder's motto-based prompt is grouped with Westbrook's field-of-study prompt. Either keep motto prompts separate or change the rule text. |
| DeadlineExtract | Correct on Princeton's apply page: Nov. 1 single-choice early action, Jan. 1 regular decision, March 1 transfer, each with the page's own sentence; all three marked "to check" because the page prints no year. | Negative test (a page with no deadlines) not run yet. |
| TranscriptCSV | Correct on the fictional transcript: all 9 courses, grades (e.g. Spanish B SL 5, Computer Science SL 7), credits 1.0, missing fields marked "not on transcript"; warnings flagged the test-document label, in-progress grade 12 and two-year IB courses. | None found in this test. Next: a real-world style multi-page foreign transcript. |

## Code and repo issues (found 13 Dec 2026)

- The tools were built in GHL AI Studio. GHL's repo (sub7an/evidapath-navigator) has 50 commits and
  ~25,600 added lines that are not in evidapath/dev. `scripts/sync-ghl.sh` refuses to sync while
  that is true; NEVER run it with `ALLOW_OVERWRITE=1`, which would delete the tools.
- Three route files exist twice with names differing only in case: `src/routes/DeadlineExtract.tsx` /
  `deadlineextract.tsx`, `OfferLetterCompare.tsx` / `offerlettercompare.tsx`, `PromptOverlap.tsx` /
  `promptoverlap.tsx`. On macOS (case-insensitive) a clone keeps only one of each.
- Prices on the site differ from the planning sheet (sheet: Activity150 $5, TranscriptCSV $9/file,
  DeadlineExtract $9/year; site: Activity150 Plus $19, TranscriptCSV 10 credits $19, PromptOverlap Plus
  $29, Family Report $19, Student Pass $59).

## Fixes (13 Dec 2026), commit c027f5b in sub7an/evidapath-navigator (GHL's repo)
- Activity150: when the AI doesn't answer, the page now shows an error and asks to try again,
  instead of offering the student's own text cut off mid-sentence as three "versions".
- Activity150 examples: "recruited and led 12 tutors" -> "managed 12 volunteer tutors" (as in the original);
  "coached 15 juniors" -> "coached younger students" (the original gives no number).
- OfferLetterCompare: with one offer the heading says "Add a second offer to compare".
- PromptOverlap: sample Calder prompt no longer motto-based; AI instruction example no longer lists
  "the school's motto" as a must-cover item (it contradicted the rule that motto prompts stay separate).
- Not changed: the lowercase route files (deadlineextract.tsx etc.) are intentional 301 redirects to the
  camel-case routes; they only clash on case-insensitive disks (macOS), not on GHL's Linux build.

## How the app code is worked on now (agreed 13 Dec 2026)
- The app (VeridaPath, all tools) lives in GHL's repo, sub7an/evidapath-navigator. GHL syncs it both ways.
- Suhail builds and publishes in GHL AI Studio. Fixes from here are committed to that repo; GHL pulls them.
- scripts/sync-ghl.sh (monorepo -> GHL) is retired: it would overwrite the tools. evidapath/dev keeps the
  data pipeline (research, Sanity) only.
- Before committing to GHL's repo on a Mac: commit only the files you changed by name (the case-clashing
  route files show as modified on macOS and must not be committed).
