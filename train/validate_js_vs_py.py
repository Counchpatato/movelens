"""在人工切分的语料上核对九维特征及两个模型的分类标签。"""
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "..", "web")
CORPUS = os.path.join(HERE, "..", "data", "corpus.json")

sys.path.insert(0, HERE)
from train_move_clf import (GAP_MARKERS, PURPOSE_MARKERS, REVIEW_MARKERS,  # noqa: E402
                            extra_feats, tfidf_row)

model = json.load(open(os.path.join(WEB, "model.json"), encoding="utf-8"))
corpus = json.load(open(CORPUS, encoding="utf-8"))

# ---- 跑 JS ----
js_out = os.path.join(HERE, "js_pred.json")
cmd = ["node", os.path.join(HERE, "validate_dump.js"), CORPUS,
       os.path.join(WEB, "model.js"), os.path.join(WEB, "engine.js"), js_out]
print("running:", " ".join(cmd[:2]), "...")
r = subprocess.run(cmd, capture_output=True, encoding="utf-8")
print(r.stdout.strip())
if r.returncode != 0:
    print("JS ERROR:", r.stderr)
    sys.exit(1)
js = json.load(open(js_out, encoding="utf-8"))

# ---- Python 侧复算 ----
full = model["models"]["full"]
stru = model["models"]["structural"]
classes = model["classes"]
markers = {"gap": GAP_MARKERS, "purpose": PURPOSE_MARKERS, "review": REVIEW_MARKERS}

rows, ex, py_full, py_stru, gold, steps = [], [], [], [], [], []
for d in corpus["docs"]:
    for s in d["sentences"]:
        pos = s["pos"]          # 与 JS 侧同源，避免取整差异造成假阳性
        f = extra_feats({"text": s["text"], "pos": pos})
        ex.append(f)
        rows.append(tfidf_row(s["text"], full["vocab"], np.array(full["idf"]),
                              full["n_max"]))
        gold.append(s["move"])
        steps.append(s["step"])

X = np.zeros((len(rows), full["n_vocab"] + len(ex[0])))
for i, r_ in enumerate(rows):
    for j, v in r_.items():
        X[i, j] = v
    X[i, full["n_vocab"]:] = np.asarray(ex[i]) * full["w_extra"]
cf = np.array(full["coef"]); bi = np.array(full["intercept"])
sc = X @ cf.T + bi
py_full = [classes[int(np.argmax(s))] for s in sc]

Xs = np.asarray(ex, dtype=float)
cs = np.array(stru["coef"]); bs = np.array(stru["intercept"])
scs = Xs @ cs.T + bs
py_stru = [classes[int(np.argmax(s))] for s in scs]

# ---- 比对 ----
print(f"\nsentences: js={len(js)} py={len(py_full)}")
assert len(js) == len(py_full)

feat_mismatch, full_mismatch, stru_mismatch = [], [], []
for i, j in enumerate(js):
    pf = np.array(j["feats"])
    if not np.allclose(pf, np.array(ex[i]), atol=1e-9, rtol=0):
        feat_mismatch.append((i, j["doc"], j["id"], pf, np.array(ex[i])))
    if j["full_move"] != py_full[i]:
        full_mismatch.append((i, j["doc"], j["id"], j["full_move"], py_full[i]))
    if j["stru_move"] != py_stru[i]:
        stru_mismatch.append((i, j["doc"], j["id"], j["stru_move"], py_stru[i]))

print(f"\n[1] 额外特征不一致: {len(feat_mismatch)} / {len(js)}")
for m in feat_mismatch[:5]:
    print("   ", m[1], m[2], "\n      js:", m[3], "\n      py:", m[4])

print(f"[2] full 模型预测不一致: {len(full_mismatch)} / {len(js)}")
for m in full_mismatch[:10]:
    print("   ", m[1], m[2], "js=", m[3], "py=", m[4])

print(f"[3] structural 模型预测不一致: {len(stru_mismatch)} / {len(js)}")
for m in stru_mismatch[:10]:
    print("   ", m[1], m[2], "js=", m[3], "py=", m[4])

# ---- JS 侧在训练集上的准确率（应接近训练集 acc）----
js_acc = sum(1 for j in js if j["full_move"] == j["move"]) / len(js)
js_stru_acc = sum(1 for j in js if j["stru_move"] == j["move"]) / len(js)
py_acc = sum(1 for t, p in zip(gold, py_full) if t == p) / len(gold)
print(f"\n训练集准确率  JS full={js_acc:.4f}  JS structural={js_stru_acc:.4f}  "
      f"PY full={py_acc:.4f}")

# ---- 分句器自检：整篇喂进去，切出来的句数应与 XML 标注一致 ----
print("\n[4] 分句器自检（整篇文本 -> 句数）")
from_engine = subprocess.run(
    ["node", "-e",
     "const fs=require('fs');globalThis.window=globalThis;"
     f"require({json.dumps(os.path.join(WEB,'engine.js'))});"
     "const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));"
     "let ok=0,bad=[];"
     "for(const d of c.docs){const t=d.sentences.map(s=>s.text).join(' ');"
     "const n=MLEngine.splitSentences(t).length;"
     "if(n===d.sentences.length)ok++;else bad.push([d.doc,d.sentences.length,n]);}"
     "console.log(JSON.stringify({ok,bad}));",
     CORPUS],
    capture_output=True, encoding="utf-8", check=True)
print("  ", from_engine.stdout.strip())
if from_engine.stderr.strip():
    print("   stderr:", from_engine.stderr.strip()[:400])

ok = (len(feat_mismatch) == 0 and len(full_mismatch) == 0 and len(stru_mismatch) == 0)
print("\n" + ("语料特征及分类标签一致性检查通过" if ok else "语料特征或分类标签存在差异"))
sys.exit(0 if ok else 1)
