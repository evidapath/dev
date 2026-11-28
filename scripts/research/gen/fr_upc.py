"""Université Paris Cité (THE #106): licences in the ODF "Licence" list whose own page states the three-year length
in words (written 2026-11-29; list in fr_upc_urls.txt). Left out: pages with no length statement, and Sciences de la
Terre / Sciences biomédicales, whose "en trois ans" refers to another programme. Fees: "Droits d'inscription /
Tarifs / Exonérations": 2026-2027 moratorium (non-EU licence students pay 178 euros), but from 2027-2028 new non-EU
students "sont désormais susceptibles d'être assujettis aux droits différenciés" (2 902 € for licence at 2026-2027
rates) unless exempt, so the differentiated amount is stored for international students.
  python3 -I scripts/research/gen/fr_upc.py
"""
import os, re, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, slugify, PAGES

ORG = "Université Paris Cité"
FEE = src("f4799073a988", "Droits d'inscription / Tarifs / Exonérations | Université Paris Cité", ORG,
          ["Montant des droits 2026-2027 : 178 euros pour une inscription en licence",
           "Tous les étudiants extracommunautaires sont désormais susceptibles d’être assujettis aux droits différenciés, sauf s’ils relèvent d’une situation d’exonération prévue par la réglementation ou d’une décision d’exonération accordée par l’établissement.",
           "Les montants des droits différenciés applicables en 2026-2027 sont les suivants : – Inscription en licence : 2 902 €",
           "Droits d’inscription 2027-2028", "l’université Paris Cité"])
FIELD = {"Arts du spectacle": "Performing Arts", "Economie et Gestion": "Economics", "Professorat des écoles": "Education", "Psychologie": "Psychology",
         "Sciences de l'éducation et de la formation": "Education", "STAPS": "Sport Science", "Chimie": "Chemistry", "Informatique et applications": "Computer Science",
         "Informatique": "Computer Science", "Physique": "Physics", "Sciences de la vie et de la Terre": "Biology", "Sciences pour la santé": "Nursing"}
PH = r"(?i)(en (?:3|trois) ans|(?:3|trois) années|6 semestres|L1, L2 et L3)"
first = None
for u in open(os.path.join(os.path.dirname(__file__), "fr_upc_urls.txt")).read().split():
    pid = hashlib.sha1(u.encode()).hexdigest()[:12]
    t = re.sub(r"\s+", " ", (PAGES / f"{pid}.txt").read_text(errors="replace"))
    name = t[: t.index(" - Paris Cité")].strip()
    m = re.search(PH, t)
    if not m or name in ("Sciences de la Terre", "Sciences biomédicales"):
        continue
    ctx = t[max(0, m.start() - 90): m.end()].strip()
    ctx = ctx[ctx.find(" ") + 1:]
    lv = re.search(r"Niveau d'études visé BAC \+3 \(niveau 6\)", t)
    q = [f"{name} - Paris Cité", ctx] + ([lv.group(0)] if lv else [])
    if not lv and not re.search(r"\b3\b|\b6 semestres", ctx):
        print("skip (no figure in quotes)", name); continue
    C = src(pid, f"Licence {name} | Université Paris Cité (ODF)", ORG, q)
    if first is None:
        first = True
        spec("fr-upc", ORG, ["Paris Cité", "Université de Paris", "University Paris Cité"], "public", "https://u-paris.fr", ("fr", "France", "EUR"),
             ("fr-paris", "Paris"), {"main": FEE, "fees": FEE},
             [("international", "Non-EU students (differentiated fees, from 2027-2028)", "Université Paris Cité differentiated licence fee (2026-2027 amount).", "fees")])
    f = next((v for k, v in FIELD.items() if name.startswith(k)), name)
    prog("fr-upc", slugify(name.replace("é", "e").replace("è", "e").replace("–", "-")), {"course": C, "fees": FEE},
         {"name": f"Licence {name}", "degree_type": "Licence (Bachelor)", "field": f, "faculty": "", "duration_years": 3, "duration_source": "course",
          "languages": ["fr"], "entry_year": "2027-2028", "platform": "", "source": "course",
          "summary": f"Licence {name}, Université Paris Cité; a three-year licence (stated on the programme page).", "application_requirements": []},
         [{"residency": "international", "currency": "EUR", "tuition_annual": 2902, "academic_year": "2027-2028 (2026-2027 amounts)", "source": "fees",
           "note": "From 2027-2028 new non-EU students may be charged the differentiated licence fee, 2 902 € at 2026-2027 rates, unless exempt; the national licence fee is 178 euros."}], [])
print("wrote fr-upc")
