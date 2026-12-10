# The real price of a computer science degree taught in English (DRAFT, not published)

Status: 8 Dec 2026 draft. A live version is on the site's Data Briefs page (computer-science-whole-degree), computed from the records, after the next deploy. Every fee below was re-read on the
university's own page on 8 Dec 2026; rows that could not be re-read that day are left out (list at
the end). Whole-degree tuition = yearly tuition x degree length (our calculation). Degree lengths come
from EvidaPath's records (checked against course pages in Nov 2026). Living costs, compulsory fees
and later-year increases are not included unless stated.

Exchange rate: European Central Bank euro reference rates of 7 Dec 2026
(https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml), USD per EUR 1.0865. USD figures are
approximate and our calculation.

## Headline (draft)

The same subject, taught in English, costs from about US$21,000 in total tuition (KAIST, South Korea)
and about US$24,000 (Charles University, Prague) to about US$292,000 (Boston University) for
international students: a gap of about fourteen times. Several of the cheaper options are 3-year
bachelor's degrees in Europe.

## Table (tuition only, international / non-EU fee)

| University | Country | Yearly tuition (official) | Years | Whole-degree tuition (our calc.) | ~USD | Source, re-read 8 Dec 2026 |
|---|---|---|---|---|---|---|
| Charles University (Computer Science) | Czechia | "7500 EUR / year" | 3 | EUR 22,500 | ~24,400 | https://is.cuni.cz/studium/eng/prijimacky/index.php?do=detail_obor&id_obor=36423 |
| KAIST (Computer Science) | South Korea | "Tuition Fees 3,433,000 3,433,000 6,866,000" (KRW, two semesters) | 4 | KRW 27,464,000 | ~20,900 | https://admission.kaist.ac.kr/intl-undergraduate/support/coa |
| Sunway University (Computer Science) | Malaysia | "USD9,779 for international" (Estimated Annual Course Fee, Year 2026) | 3 | USD 29,337 | 29,337 | https://sunwayuniversity.edu.my/faculty-of-engineering-and-technology/courses/bachelor-of-science-honours-computer-science |
| Maastricht University (Computer Science) | Netherlands | "institutional tuition fee ... €18,700" | 3 | EUR 56,100 | ~61,000 | https://www.maastrichtuniversity.nl/education/bachelor/programmes/computer-science/tuition-fees |
| École Polytechnique (Bachelor, double major) | France | "€19,600 for non-EU (non-EEA) students" (2027 intake) | 3 | EUR 58,800 | ~63,900 | https://programmes.polytechnique.edu/en/bachelor/about-the-bachelor/faq |
| Trinity College Dublin (Computer Science) | Ireland | "€23,250.00" Non-EU Year 1, 2027/28 | 4 | EUR 93,000 (Year 1 fee x 4; later years not published) | ~101,000 | https://www.tcd.ie/courses/undergraduate/fees/ |
| Boston University (Computer Science) | United States | "Tuition $73,024" (2026/2027) | 4 | USD 292,096 | 292,096 | https://www.bu.edu/admissions/tuition-aid/tuition/ |

Notes to check before publishing:
- KAIST: the USD conversion uses ECB KRW; KAIST's page lists other costs (e.g. NHI premiums) not included.
- Sunway: the page calls the fee an estimate for 2026.
- Trinity: only the Year 1 fee is published.

## Left out (could not be re-read on 8 Dec 2026, or data needs checking)

- Kyushu, Budapest University of Technology and Economics, Asia Pacific University, Columbia,
  University of Chicago: the fee was not found in the page text fetched (script-loaded pages or PDF wording).
- Eindhoven University of Technology, University of Southern California: no fee source matched in our research files.
- Cheapest programmes overall (Freie Universität Berlin, Harbin, Tianjin, Xi'an Jiaotong, ETH Zurich,
  EPFL) are taught in German or Chinese, not English (Harbin's page: "Chinese-taught CNY 20,000/year",
  "English-taught CNY 26,000/year"). A separate story could cover them, clearly labelled.

## Data to check in EvidaPath (found while building this)

- University of Vienna, Freiburg, Heidelberg, Tübingen, American University of Sharjah: the cost
  record's year field says "per semester". Checked 10 Dec 2026: the stored figure is yearly (e.g.
  Vienna's fee note: "tuition €726.72 + Students' Union fee €26.20 = €752.92 per semester", stored as
  €1,453.44 tuition a year). Only the label is misleading; no fix to the figures needed.
- University of Bonn, Miskolc, Obuda, Pécs, Khalifa: fee year not stated on the source.
- UAE (AED) programmes: no official AED rate fetched (UAE Central Bank page returned 403), so not converted.
- Boston University appears once per computer science programme (5 records); fine in the app, but
  deduplicated here.
