# backup.py <out.ndjson> : every published document in the staging dataset, one per line.
# Taken before a fold (scripts/research/fold.py reads it) and before any large apply.
import sys, json, collections
sys.path.insert(0, "scripts/research")
from q import q

docs = []
for t in ["university", "program", "costProfile", "admissionsRequirement", "applicantCategory", "sourceRecord",
          "decisionPlan", "scholarship", "country", "city"]:
    docs += q(f'*[_type=="{t}" && !(_id in path("drafts.**"))]')
docs += q('*[!(_type in ["university","program","costProfile","admissionsRequirement","applicantCategory","sourceRecord",'
          '"decisionPlan","scholarship","country","city"]) && !(_id in path("drafts.**"))]')
open(sys.argv[1], "w").write("".join(json.dumps(d, ensure_ascii=False) + "\n" for d in docs))
print(len(docs), collections.Counter(d["_type"] for d in docs).most_common(8))
