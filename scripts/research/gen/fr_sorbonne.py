"""Sorbonne Université (THE #75): licences in the Faculty of Arts and Humanities catalogue (formations-lettres,
"Licence" list) whose own page states the length with a figure ("correspond à 6 semestres", "en 3 ans") (written
2026-11-29; list in fr_sorbonne_urls.txt). Pages with no such statement are left out, as is LLCER Allemand (3 years
only for students who already know German). The Faculties of Science and Health catalogues were not read.
Fees: "Enrolment procedures and tuition fees" (2026/2027 bachelor's €178; non-EU students subject to differentiated
fees may apply for an exemption) and the 8/07/2026 news item on the Governing Board's exemption policy.
  python3 -I scripts/research/gen/fr_sorbonne.py
"""
import os, re, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, slugify, PAGES

ORG = "Sorbonne Université"
FEE = src("c5efe861880a", "Enrolment procedures and tuition fees | Sorbonne University", ORG,
          ["Enrolment fees for the 2026/2027 academic year*: Bachelor’s degree programmes: €178",
           "Non-EU students who are subject to differentiated tuition fees but are not automatically exempt may apply for an exemption.",
           "Sorbonne University has introduced an exemption policy", "Enrolment procedures and tuition fees | Sorbonne Université", "Sorbonne University 21, rue de l'école de médecine 75006 Paris"])
NEWS = src("af0ea5ca9f7e", "The Governing Board at Sorbonne University unanimously approves its exemption policy for international students for the 2026-2027 academic year", ORG,
           ["It will ensure that all non-EU students will pay the same tuition fees as other students"])
FIELD = [("Langues étrangères appliquées", "Languages"), ("Lettres Modernes", "Literature"), ("Géographie", "Geography"), ("LLCER", "Languages")]
first = None
for u in open(os.path.join(os.path.dirname(__file__), "fr_sorbonne_urls.txt")).read().split():
    pid = hashlib.sha1(u.encode()).hexdigest()[:12]
    f = PAGES / f"{pid}.txt"
    if not f.exists():
        continue
    t = re.sub(r"\s+", " ", f.read_text(errors="replace"))
    m = re.search(r"[^.]{0,80}(?:correspond à 6 semestres|en 3 ans)[^.]{0,20}", t)
    if not m or " - Catalogue des formations" not in t or "Allemand" in t[:80]:
        continue
    name = t[: t.index(" - Catalogue des formations")].strip()
    C = src(pid, f"{name} | Sorbonne Université, Faculté des Lettres", ORG, [f"{name} - Catalogue des formations", m.group(0).strip()])
    if first is None:
        first = True
        spec("fr-sorbonne", ORG, ["Sorbonne University", "Sorbonne"], "public", "https://www.sorbonne-universite.fr", ("fr", "France", "EUR"), ("fr-paris", "Paris"),
             {"main": FEE, "fees": FEE}, [("all-students", "All students (non-EU: after exemption)", "Sorbonne Université bachelor's enrolment fee, 2026/2027.", "fees")])
    fld = next((v for k, v in FIELD if k in name), "Languages")
    slug = slugify(name.lower().replace("licence", "").replace("é", "e").replace("è", "e").replace("ô", "o").replace("é", "e"))[:70].strip("-")
    prog("fr-sorbonne", slug, {"course": C, "fees": FEE, "news": NEWS},
         {"name": ("Licence " + name[8:]) if name.startswith("LICENCE ") else name, "degree_type": "Licence (Bachelor)", "field": fld, "faculty": "", "duration_years": 3,
          "duration_source": "course", "languages": ["fr"], "entry_year": "2026-2027", "platform": "", "source": "course",
          "summary": f"{name}, Faculté des Lettres, Sorbonne Université; a three-year licence.", "application_requirements": []},
         [{"residency": "all-students", "currency": "EUR", "tuition_annual": 178, "academic_year": "2026/2027", "source": "fees",
           "note": "Bachelor's enrolment fee €178 (2026/2027). Non-EU students subject to differentiated fees must apply for an exemption; Sorbonne's board policy is that all non-EU students pay the same fees as other students."}], [])
print("wrote fr-sorbonne")
