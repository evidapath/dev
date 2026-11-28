"""Université Paris-Saclay (THE #95): licences on the university's "Licence" list whose own page states the
three-year length with a figure (written 2026-11-29): Chimie ("se déroule en 3 années"), Mathématiques ("au bout
de 3 années d'études"), Sciences de la Vie ("Tout au long des 3 années"). Other licence pages give no length with a
figure (or none at all) and are left out. Fees: English "Tuition fees" page: Bachelor level €178 (stated for
2025-2026; "2026-2027 fees coming soon"); non-EU students subject to differentiated fees get a partial exemption to
the domestic rate (CA-2026-013).
  python3 -I scripts/research/gen/fr_saclay.py
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, PAGES

ORG = "Université Paris-Saclay"
FEE = src("5f0639bf2e28", "Tuition fees | Université Paris-Saclay", ORG,
          ["For the 2025–2026 academic year, tuition fees are set as follows (2026-2027 fees coming soon): Bachelor level Master level Doctoral level €178",
           "non-EU students who are subject to differentiated fees are eligible for a partial exemption, which brings the differentiated registration fees in line with the fees applicable to domestic students",
           "Tuition fees | Université Paris-Saclay"])
ROWS = [("4e80b1e60fab", "chimie", "Chimie", "Chemistry", r"La licence de Chimie se déroule en 3 anné\w*"),
        ("cb4eb8c88959", "mathematiques", "Mathématiques", "Mathematics", r"La Licence est un diplôme qui s'obtient au bout de 3 années d'études"),
        ("fabf2a0c8afb", "sciences-de-la-vie", "Sciences de la Vie", "Biology", r"Tout au long des 3 années")]
MAIN = src("fabf2a0c8afb", "Sciences de la Vie | Université Paris-Saclay", ORG,
           ["Sciences de la Vie | Université Paris-Saclay", "Siège de l'université 3 rue Joliot Curie, Bâtiment Breguet, 91190 Gif-sur-Yvette"])
spec("fr-saclay", ORG, ["Paris-Saclay University", "Paris-Saclay"], "public", "https://www.universite-paris-saclay.fr", ("fr", "France", "EUR"),
     ("fr-gif-sur-yvette", "Gif-sur-Yvette"), {"main": MAIN, "fees": FEE},
     [("all-students", "All students (non-EU: partial exemption to domestic rate)", "Université Paris-Saclay bachelor-level tuition fee.", "fees")])
for pid, slug, name, field, pat in ROWS:
    t = re.sub(r"\s+", " ", (PAGES / f"{pid}.txt").read_text(errors="replace"))
    q = re.search(pat, t).group(0)
    C = src(pid, f"Licence {name} | Université Paris-Saclay", ORG, [f"{name} | Université Paris-Saclay", q])
    prog("fr-saclay", slug, {"course": C, "fees": FEE},
         {"name": f"Licence {name}", "degree_type": "Licence (Bachelor)", "field": field, "faculty": "", "duration_years": 3, "duration_source": "course",
          "languages": ["fr"], "entry_year": "2027-2028", "platform": "", "source": "course",
          "summary": f"Licence {name}, Université Paris-Saclay; three years (stated on the programme page).", "application_requirements": []},
         [{"residency": "all-students", "currency": "EUR", "tuition_annual": 178, "academic_year": "2025-2026 (2026-2027 not yet published on the page)", "source": "fees",
           "note": "Bachelor level €178 (2025-2026; 2026-2027 fees coming soon). Non-EU students subject to differentiated fees get a partial exemption to the domestic rate."}], [])
print("wrote fr-saclay")
