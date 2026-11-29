"""M2 fetch helper: python -I art/tools/m2fetch.py <id> <n> <jobId> <imageId> [...]
Downloads each attempt via artkit.fetch, appends to art/attempts/ledger.txt and keeps
art/attempts/m2_ids.json ("<id>__<n>" -> {job, image}) so accept can record the image id."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import artkit
IDS = os.path.join(artkit.ATT, "m2_ids.json")
ids = json.load(open(IDS)) if os.path.exists(IDS) else {}
t = sys.argv[1:]
for i in range(0, len(t), 4):
    aid, n, job, img = t[i:i + 4]
    artkit.fetch(aid, n, f"https://api.pixellab.ai/mcp/images/{job}/download")
    open(os.path.join(artkit.ATT, "ledger.txt"), "a").write(f"{aid} {n} {job}\n")
    ids[f"{aid}__{n}"] = {"job": job, "image": img}
json.dump(ids, open(IDS, "w"), indent=1)
