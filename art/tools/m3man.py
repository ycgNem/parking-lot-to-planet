"""M3 manifest helper (art/manifest.json). Keeps key order and formatting of existing entries.
  python -I art/tools/m3man.py add <entries.json>          append entries whose id is new (status todo)
  python -I art/tools/m3man.py set <id> <status> <pixellabId>
  python -I art/tools/m3man.py prompt <id> <text>
  python -I art/tools/m3man.py key <id> <key> <json-value>
  python -I art/tools/m3man.py todo                         list M3 entries not done/weak
"""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = os.path.join(ROOT, "art", "manifest.json")
raw = open(P, encoding="utf-8").read()
m = json.loads(raw)
by = {a["id"]: a for a in m["assets"]}
cmd = sys.argv[1]
if cmd == "add":
    for e in json.load(open(sys.argv[2], encoding="utf-8")):
        if e["id"] not in by:
            m["assets"].append(e); by[e["id"]] = e
            print("added", e["id"])
elif cmd == "set":
    by[sys.argv[2]]["status"] = sys.argv[3]
    by[sys.argv[2]]["pixellabId"] = sys.argv[4]
elif cmd == "prompt":
    by[sys.argv[2]]["prompt"] = sys.argv[3]
elif cmd == "key":
    by[sys.argv[2]][sys.argv[3]] = json.loads(sys.argv[4])
elif cmd == "todo":
    for a in m["assets"]:
        if a.get("milestone") == "M3" and a.get("status") not in ("done", "weak"):
            print(a["id"], a.get("status"))
    sys.exit(0)
head = raw[:raw.index('"assets": [')]
body = '"assets": [\n' + ',\n'.join('    ' + json.dumps(a, ensure_ascii=False) for a in m["assets"]) + '\n  ]\n}\n'
open(P, "w", encoding="utf-8", newline="\n").write(head + body)
