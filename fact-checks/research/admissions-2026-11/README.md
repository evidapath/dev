# Entry requirements added 2026-11-29

One spec per university (or per programme group). Each spec quotes the university's own admissions
pages, or the national admissions body where it sets the rule (University Admissions in Sweden; the
University of California system for UC campuses). `scripts/research/gen/add_admissions.py <spec>`
copies the spec into every research JSON of that university; `build.py` then writes one
`admissionsRequirement` per programme and curriculum. Abu Dhabi University and Charles University
are per-programme (`gen/ae_adu_admissions.py`, `gen/cz_cuni_admissions.py`), quoting each
programme's own page.

Re-running a university's generator rewrites its JSONs: run add_admissions.py (or the per-programme
script) again afterwards.

What the rows say, in short:
- Numeric cut-offs where the university publishes one: UC campuses (3.4 GPA for nonresidents in
  A-G courses), Tel Aviv (80 average; IB 24 points; Indian Board 75%; SAT 1100 / ACT 21 where
  needed), Abu Dhabi University (UAE certificate percentages per programme).
- "No minimum grade published" plus the actual rule (holistic review, SAT/ACT policy, required
  subjects, entrance tests, diploma eligibility) everywhere else. Most US, Japanese and Chinese
  universities publish no school-grade cut-off for international applicants.
- English and Chinese/German language minimums where published.

Not covered here: the five universities in the 2026-11-27 batch-3 pending files (Ghent, Grenoble
Alpes, Paris Cité, Sorbonne, Paris-Saclay) still have no entry rows; research them before or after
applying those files.

Gaps noted while reading:
- Lund International Business: the entry-requirements tab didn't load as text; only the general
  Swedish requirements are stored.
- NUS: per-qualification details sit in collapsed panels that don't load as text; the general rule
  (12 years of education, holistic, programme prerequisites) is stored.
- Kyushu: only the 2026 application instructions were read (newer ones not checked).
- Virginia Tech and NC State: English test minimums sit in collapsed panels; only what was visible
  (NC State PTE 58) is stored.
