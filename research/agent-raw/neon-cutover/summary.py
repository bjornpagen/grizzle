"""Rolls round neon-cutover's per-slice verdicts.json into findings.json and SUMMARY.md's tables (usage: python3 -I summary.py)."""
import collections
import json
import pathlib

R = pathlib.Path(__file__).parent
slices = [s["slice_id"] for s in json.loads((R / "slices.json").read_text())["slices"]]
status = json.loads((R / "status.json").read_text())
rows, missing = [], []
for s in slices:
    f = R / s / "verdicts.json"
    if not f.exists():
        missing.append(s)
        continue
    d = json.loads(f.read_text())
    for x in d.get("findings", []):
        rows.append({"slice": s, "id": x.get("id", x.get("n")), "verdict": x["verdict"], "severity": x.get("severity", "?"),
                     "title": x["title"], "files": x.get("files", []), "disposition": x.get("disposition", "")})
(R / "findings.json").write_text(json.dumps(rows, indent="\t") + "\n")
c = collections.Counter((r["verdict"], r["severity"]) for r in rows)
print("missing verdicts:", missing)
print(len(rows), "findings")
for k, v in sorted(c.items()):
    print(k, v)
