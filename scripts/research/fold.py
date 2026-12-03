# fold.py <backup.ndjson> <out-prefix> [pending.ndjson ...]
#
# Sanity's free plan allows 10,000 documents. Storing every fee and entry rule as its own
# document (one per programme x residency, one per programme x curriculum) filled it. This
# folds them into the programme document instead:
#   program.costs[]       <- each costProfile (its residency category's label/description copied in)
#   program.admissions[]  <- each admissionsRequirement (its curriculum category copied in)
# Each embedded row keeps its source_refs (references to sourceRecord documents, which stay as
# documents: one per official page, shared by many rows, so quotes aren't copied hundreds of
# times). The folded documents (costProfile, admissionsRequirement, applicantCategory) are
# deleted. Nothing is dropped: each folded field is copied as stored.
#
# Input: a backup of the live dataset (ndjson, one document per line) plus pending mutation
# files in the old format, applied in the order given (createOrReplace replaces a document,
# patch.set sets fields). Output: <out-prefix>-NN.ndjson files of mutations that take the live
# dataset to the folded state, each under ~600 KB so scripts/apply-sanity-mutations.sh can send it:
#   1) per university: patches of its existing programmes/university (ifRevisionID = live rev)
#      + deletes of its folded documents (each file lowers the document count);
#   2) creates of new documents (new universities and programmes, already folded).
# Also prints the document count before and after.
import json, sys, hashlib, collections, re

FOLD = {"costProfile", "admissionsRequirement", "applicantCategory"}
SYSTEM = {"_id", "_rev", "_createdAt", "_updatedAt", "_type"}


def load(path):
    return [json.loads(l) for l in open(path) if l.strip()]


def set_path(doc, path, value):
    parts = path.split(".")
    o = doc
    for p in parts[:-1]:
        o = o.setdefault(p, {})
    o[parts[-1]] = value


backup = load(sys.argv[1])
prefix = sys.argv[2]
live = {d["_id"]: d for d in backup}
data = {k: json.loads(json.dumps(v)) for k, v in live.items()}
for f in sys.argv[3:]:
    for m in load(f):
        if "createOrReplace" in m:
            d = m["createOrReplace"]
            data[d["_id"]] = d
        elif "create" in m:
            data[m["create"]["_id"]] = m["create"]
        elif "createIfNotExists" in m:
            data.setdefault(m["createIfNotExists"]["_id"], m["createIfNotExists"])
        elif "patch" in m:
            p = m["patch"]
            d = data.get(p["id"])
            if d is None:
                continue
            for k, v in (p.get("set") or {}).items():
                set_path(d, k, v)
            for k, v in (p.get("setIfMissing") or {}).items():
                d.setdefault(k, v)
            for k in p.get("unset") or []:
                d.pop(k, None)
        elif "delete" in m:
            data.pop(m["delete"]["id"], None)


def key(doc_id):
    return hashlib.sha1(doc_id.encode()).hexdigest()[:12]


def category(ref):
    c = data.get((ref or {}).get("_ref", ""))
    if not c:
        return {}
    return {"category_id": c["_id"], "category_label": c.get("label"), "category_description": c.get("description"),
            "category_kind": c.get("category_kind") or c.get("kind")}


# a folded-type record another (non-folded) document points at stays a document, and is not
# also embedded (that would show the row twice)
REF = re.compile(r'"_ref":\s*"([^"]+)"')
pinned = set()
for d in data.values():
    if d["_type"] not in FOLD and d["_type"] != "program":
        pinned |= set(REF.findall(json.dumps(d)))
for d in data.values():
    if d["_type"] == "program":
        pinned |= {r for r in REF.findall(json.dumps({k: v for k, v in d.items() if k != "source_refs"})) if r in data and data[r]["_type"] in FOLD}
pinned = {i for i in pinned if i in data and data[i]["_type"] in FOLD}
pinned_cats = set()
for i in pinned:
    pinned_cats |= {r for r in REF.findall(json.dumps(data[i])) if r in data and data[r]["_type"] == "applicantCategory"}
pinned |= pinned_cats

by_program = collections.defaultdict(lambda: {"costs": [], "admissions": []})
for d in data.values():
    if d["_id"] in pinned:
        continue
    if d["_type"] == "costProfile" and d.get("program_ref"):
        item = {k: v for k, v in d.items() if k not in SYSTEM | {"program_ref", "residency_category_ref"}}
        item.update(_key=key(d["_id"]), _type="programCost", record_id=d["_id"], **{f"residency_{k.split('_', 1)[1]}": v for k, v in category(d.get("residency_category_ref")).items()})
        by_program[d["program_ref"]["_ref"]]["costs"].append(item)
    elif d["_type"] == "admissionsRequirement" and d.get("program_ref"):
        item = {k: v for k, v in d.items() if k not in SYSTEM | {"program_ref", "prior_curriculum_category_ref"}}
        item.update(_key=key(d["_id"]), _type="programAdmission", record_id=d["_id"], **{f"curriculum_{k.split('_', 1)[1]}": v for k, v in category(d.get("prior_curriculum_category_ref")).items()})
        by_program[d["program_ref"]["_ref"]]["admissions"].append(item)

final = {}
for i, d in data.items():
    if d["_type"] in FOLD:
        if i in pinned:
            final[i] = d
        continue
    nd = json.loads(json.dumps(d))
    if d["_type"] == "program":
        f = by_program.get(i, {"costs": [], "admissions": []})
        nd["costs"] = sorted(f["costs"], key=lambda x: x["record_id"])
        nd["admissions"] = sorted(f["admissions"], key=lambda x: x["record_id"])
    final[i] = nd

# sourceRecords all stay (embedded rows still reference them); none is deleted here.
# folded documents no remaining document needs (any document still referencing one keeps it)
referenced = set()
for d in final.values():
    referenced |= set(REF.findall(json.dumps(d)))
kept_folded = [i for i in data if data[i]["_type"] in FOLD and (i in referenced or i in pinned)]
for i in kept_folded:
    final[i] = data[i]

missing_prog = [p for p in by_program if p not in final]
if missing_prog:
    print(f"warning: {len(missing_prog)} folded records point at programmes that don't exist, e.g. {missing_prog[:3]}")


def owner(doc_id):
    if doc_id.startswith("applicantCategory-"):
        return "~~categories"  # last: fee/entry rows in other files may still point at a category
    m = re.match(r"^(?:program|university|costProfile|admissionsRequirement)-([a-z]{2}-[a-z0-9-]+?)(?:-|$)", doc_id)
    return m.group(1) if m else "~other"


def same(a, b):
    strip = lambda d: {k: v for k, v in d.items() if k not in {"_rev", "_createdAt", "_updatedAt"}}
    return json.dumps(strip(a), sort_keys=True) == json.dumps(strip(b), sort_keys=True)


groups = collections.defaultdict(list)
creates = []
for i, d in final.items():
    if i in live:
        if same(live[i], d):
            continue
        sets = {k: v for k, v in d.items() if k not in SYSTEM}
        unset = [k for k in live[i] if k not in d and k not in SYSTEM]
        p = {"id": i, "ifRevisionID": live[i]["_rev"], "set": sets}
        if unset:
            p["unset"] = unset
        groups[owner(i)].append({"patch": p})
    else:
        creates.append({"createOrReplace": {k: v for k, v in d.items() if k not in {"_rev", "_createdAt", "_updatedAt"}}})
for i in live:
    if i not in final:
        groups[owner(i)].append({"delete": {"id": i}})

LIMIT = 600_000
files, cur, size = [], [], 0


def flush():
    global cur, size
    if cur:
        files.append(cur)
    cur, size = [], 0


for g in sorted(groups):
    ms = sorted(groups[g], key=lambda m: 0 if "patch" in m else 1)  # patches before deletes
    blob = sum(len(json.dumps(m, ensure_ascii=False)) + 1 for m in ms)
    if size + blob > LIMIT:
        flush()
    for m in ms:
        s = len(json.dumps(m, ensure_ascii=False)) + 1
        if size + s > LIMIT and cur:
            flush()
        cur.append(m)
        size += s
flush()
n_migrate = len(files)
# new documents: referenced targets (sources, categories, cities, countries) before what cites them
order = {"country": 0, "city": 1, "sourceRecord": 2, "applicantCategory": 3, "university": 4}
creates.sort(key=lambda m: order.get(m["createOrReplace"]["_type"], 5))
for m in creates:
    s = len(json.dumps(m, ensure_ascii=False)) + 1
    if size + s > LIMIT and cur:
        flush()
    cur.append(m)
    size += s
flush()
for n, ms in enumerate(files, 1):
    open(f"{prefix}-{n:02d}.ndjson", "w").write("".join(json.dumps(m, ensure_ascii=False) + "\n" for m in ms))
if len(sys.argv) > 1 and __import__("os").environ.get("FOLD_DUMP"):  # folded dataset, for the equivalence test
    open(__import__("os").environ["FOLD_DUMP"], "w").write("".join(json.dumps(d, ensure_ascii=False) + "\n" for d in final.values()))
count = collections.Counter(d["_type"] for d in final.values())
print(f"documents: live {len(live)} -> after {len(final)}  ({dict(count.most_common(8))})")
print(f"files: {len(files)} ({n_migrate} migrate existing data, {len(files) - n_migrate} add new); "
      f"{sum(len(g) for g in groups.values())} patches/deletes, {len(creates)} creates; folded kept because still referenced: {len(kept_folded)}")
