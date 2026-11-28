"""Ghent University (THE #92 =): Dutch-taught bachelor's programmes in the UGent Studiekiezer for 2027-2028
(written 2026-11-29; slugs in be_ugent_slugs.txt). The finder lazy-loads results 20 at a time, so the list was
collected per faculty (and per interest area for Letteren en Wijsbegeerte); about 45 Letteren en Wijsbegeerte
language-combination bachelor's were not reachable this way and are not added. The three English-taught
bachelor's are left out: their non-EEA fee is given only as "the same as for the Master Programme".
Fee: "Tuition Fee Bachelor Programme ... 2026-2027" (EEA and non-EEA students in Dutch-taught programmes).
  python3 -I scripts/research/gen/be_ugent.py
"""
import os, re, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, slugify, PAGES

ORG = "Ghent University"
FEE = src("71f5f31d2cf8", "Tuition Fee Bachelor Programme, Linking Programme and Preparatory Programme 2026-2027 | Ghent University", ORG,
          ["Tuition Fee Bachelor Programme, Linking Programme and Preparatory Programme 2026-2027",
           "EEA-students and N on-EEA students enrolled for Dutch- taught programmes with a diplomacontract",
           "€ 305.40 fixed amount + € 14.60 per credit For 60 credits: € 1181.40", "© 2026 Ghent University"])
FIELD = [("rechten", "Law"), ("criminolog", "Criminology"), ("geneeskunde", "Medicine"), ("diergeneeskunde", "Veterinary Medicine"), ("tandheelkunde", "Dentistry"),
         ("farmac", "Pharmacy"), ("biomedische", "Biomedical Science"), ("psycholog", "Psychology"), ("pedagog", "Education"), ("economi", "Economics"),
         ("handelswetenschappen", "Business"), ("bedrijfskunde", "Business"), ("bestuurskunde", "Politics"), ("politieke", "Politics"), ("sociolog", "Sociology"),
         ("communicatie", "Media and Communication"), ("informatica", "Computer Science"), ("wiskunde", "Mathematics"), ("fysica", "Physics"), ("chemie", "Chemistry"),
         ("biochemie", "Biochemistry"), ("biologie", "Biology"), ("geologie", "Earth Sciences"), ("geografie", "Geography"), ("architectuur", "Architecture"),
         ("ingenieurswetenschappen", "Engineering"), ("bio-ingenieur", "Engineering"), ("bio-industri", "Engineering"), ("geschiedenis", "History"),
         ("archeologie", "Archaeology"), ("kunstwetenschappen", "Art History"), ("wijsbegeerte", "Philosophy"), ("moraalwetenschap", "Philosophy"),
         ("taalkunde", "Linguistics"), ("taal- en letterkunde", "Languages"), ("talen en culturen", "Languages"), ("oosterse", "Asian Studies"),
         ("revalidatie", "Physiotherapy"), ("lichamelijke opvoeding", "Sport Science"), ("logopedie", "Speech and Language Therapy"), ("voedings", "Nutrition Sciences"),
         ("biowetenschappen", "Biology"), ("toegepaste", "Linguistics"), ("vergelijkende", "Comparative Literature"), ("afrikaanse", "African Studies")]
first, seen = None, set()
for s in open(os.path.join(os.path.dirname(__file__), "be_ugent_slugs.txt")).read().split():
    pid = hashlib.sha1(f"https://studiekiezer.ugent.be/2027/{s}".encode()).hexdigest()[:12]
    f = PAGES / f"{pid}.txt"
    if not f.exists():
        print("skip (not saved)", s); continue
    t = re.sub(r"\s+", " ", f.read_text(errors="replace"))
    m = re.search(r"bacheloropleiding (\d) jaar (\d+) studiepunten Faculteit (.+?) Nederlands\b", t)
    title = re.search(r"Universiteit Gent: (.+?) De studiekiezer", t)
    if not m or not title:
        print("skip", s); continue
    name = title.group(1).strip()
    C = src(pid, f"{name} | UGent Studiekiezer 2027-2028", ORG, [f"Universiteit Gent: {name}", "2027-2028", m.group(0)])
    if first is None:
        first = True
        spec("be-ugent", ORG, ["Universiteit Gent", "UGent"], "public", "https://www.ugent.be", ("be", "Belgium", "EUR"), ("be-ghent", "Ghent"),
             {"main": FEE, "fees": FEE}, [("all-students", "EEA and non-EEA students (Dutch-taught)", "UGent tuition for Dutch-taught bachelor's programmes, 2026-2027.", "fees")])
    low = name.lower()
    field = next((v for k, v in FIELD if k in low), name)
    slug = slugify(re.sub(r"^(arts|science|laws)-in-(de-|het-)?", "", s.replace("bachelor-of-", "")).replace("combinatie-van-ten-minste-twee-talen-", "").replace("-en-de-", "-"))
    if slug in seen:
        continue
    seen.add(slug)
    prog("be-ugent", slug, {"course": C, "fees": FEE},
         {"name": name, "degree_type": name.split(" in ")[0], "field": field, "faculty": f"Faculteit {m.group(3)}", "duration_years": int(m.group(1)),
          "duration_source": "course", "languages": ["nl"], "entry_year": "2027-2028", "platform": "", "source": "course",
          "summary": f"{name}, Faculteit {m.group(3)}, Ghent University; bachelor's programme, {m.group(1)} years, {m.group(2)} credits, taught in Dutch.",
          "application_requirements": []},
         [{"residency": "all-students", "currency": "EUR", "tuition_annual": 1181.40, "academic_year": "2026-2027 (2027-2028 rate not yet on this page)", "source": "fees",
           "note": "Dutch-taught programmes, EEA and non-EEA students: € 305.40 fixed amount + € 14.60 per credit; for 60 credits € 1181.40 (2026-2027)."}], [])
print("be-ugent", len(seen))
