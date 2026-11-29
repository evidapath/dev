# add_admissions.py <spec.json> [...] : add one university's entry requirements (sourced) to every
# research JSON in its folder(s), so build.py writes admissionsRequirement records for each programme.
# Spec (fact-checks/research/admissions-2026-11/<uni>.json):
#   {"uni": "us-yale", "folders": [optional; default every folder], "only": "<optional regex on slug>",
#    "sources": {"adm": {"page", "title", "organization", "quotes": [...]}},  (url comes from the saved page)
#    "admissions": [{"curriculum": "ib"|"a-level"|"us-hs"|"cbse"|"abitur"|"uae-shs"|"international-other",
#                    "source": "adm", "threshold": "...", "required_subjects": [], "tests": [...],
#                    "english": {"test_name", "min_score", "source", "notes"}}]}
# Every quote is checked against its saved page here (build.py checks again). Generators rewrite the
# JSONs, so re-run this after re-running a university's generator. A JSON that already has admissions
# is left alone unless the spec says "replace": true.
import json, os, re, sys, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src  # src asserts each quote is on the saved page

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../fact-checks/research/courses-2026-11")
for path in sys.argv[1:]:
    spec = json.load(open(path))
    # raises if a quote isn't on its saved page
    spec["sources"] = {k: src(s["page"], s["title"], s["organization"], s["quotes"]) for k, s in spec["sources"].items()}
    for a in spec["admissions"]:
        assert all(x in spec["sources"] for x in (a["source"] if isinstance(a["source"], list) else [a["source"]])), a["source"]
        e = a.get("english")
        assert not e or not e.get("source") or e["source"] in spec["sources"], e
    n = skipped = 0
    touched = set()
    for folder in spec.get("folders") or sorted(os.listdir(ROOT)):
        if not os.path.isdir(os.path.join(ROOT, folder)):
            continue
        for f in sorted(glob.glob(os.path.join(ROOT, folder, "*.json"))):
            d = json.load(open(f))
            if d.get("uni") != spec["uni"] or (spec.get("only") and not re.search(spec["only"], d["slug"])):
                continue
            touched.add(folder)
            if d.get("admissions") and not spec.get("replace"):
                skipped += 1
                continue
            for k, s in spec["sources"].items():
                if k in d["sources"] and d["sources"][k]["page"] != s["page"]:
                    raise SystemExit(f"{f}: source key {k} already used for another page")
                d["sources"][k] = s
            d["admissions"] = spec["admissions"]
            json.dump(d, open(f, "w"), indent=1, ensure_ascii=False)
            n += 1
            touched.add(folder)
    print(f"{spec['uni']}: admissions added to {n} programme files ({skipped} already had them); folders: {' '.join(sorted(touched))}")
