# Organic growth work (from 18 Dec 2026)

Goal: organic traffic only (no forum posting, no outreach). Search demand comes from Google's
autocomplete (`2026-12-18-google-suggest.json`); pages answer it from checked records only.

## Built (GHL repo sub7an/evidapath-navigator)
- 6478ba1: /study-in/<country>/cost pages answer "cost of studying in X", "cheapest university for
  international students in X" and "is university free in X" from the checked fee rows (tuition only,
  scoped "on VeridaPath"), with FAQPage JSON-LD.
- f367a91: /ib-requirements (index by country) and /ib-requirements/<university>: each programme's IB
  Diploma rule in the university's own words (143 universities on 18 Dec), linked to course pages;
  both in the sitemap.

## Next
- A-level requirements by subject; "college application deadlines 2027" page; Activity150 guide page
  (character limit, examples); proof-of-funds by country (needs official government pages first).
- veridapath.com is not verified in Search Console yet (Suhail is doing it). Then submit
  https://veridapath.com/sitemap.xml and run "Change of address" from evidapath.com.

## IMPORTANT: building the app on a Mac
The repo has route files whose names differ only in case (DeadlineExtract.tsx / deadlineextract.tsx,
same for OfferLetterCompare and PromptOverlap). On macOS's default case-insensitive disk a clone keeps
only one of each, so a build there regenerates src/routeTree.gen.ts WITHOUT those tools; committing that
would break them. Build and commit from a case-sensitive volume, e.g.:
  hdiutil create -size 3g -fs "Case-sensitive APFS" -type SPARSE -volname vpcs cs
  hdiutil attach cs.sparseimage -mountpoint <dir> -nobrowse; git clone ... <dir>/repo
Never commit routeTree.gen.ts from a case-insensitive clone.
