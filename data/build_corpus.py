"""把 CaRS-50 的 50 个 XML 解析成结构化语料 corpus.json

输入：cars50/*.xml
输出：corpus.json  [{doc, category, doi, title, sentences:[{id,text,step,move,para_idx,pos}]}]
"""
import glob
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "cars50")
OUT = os.path.join(HERE, "corpus.json")

# 标签含义依据 Omotola et al. (2025), Table 1。
STEP_DESC = {
    "1a": "Claiming centrality（宣称重要性）",
    "1b": "Making topic generalizations（主题概括）",
    "1c": "Reviewing items of previous research（回顾前人研究）",
    "2a": "Counter-claiming（反驳已有观点）",
    "2b": "Indicating a gap（指出缺口）",
    "2c": "Question-raising（提出问题）",
    "2d": "Continuing a tradition（延续传统）",
    "3a": "Stating purpose/objective（陈述目的）",
    "3b": "Announcing present research（宣告本研究）",
    "3c": "Announcing principal findings（宣告主要发现）",
    "3d": "Indicating structure（说明结构）",
}


def unescape(s):
    s = (s.replace("&lt;", "<").replace("&gt;", ">")
          .replace("&quot;", '"').replace("&apos;", "'")
          .replace("&amp;", "&"))
    return re.sub(r"\s+", " ", s).strip()


def parse_one(path):
    raw = open(path, encoding="utf-8").read()

    def grab(tag):
        m = re.search(rf"<{tag}>(.*?)</{tag}>", raw, re.S)
        return unescape(m.group(1)) if m else ""

    doc = {
        "doc": grab("fulltextID"),
        "title": grab("title"),
        "authors": grab("authors"),
        "doi": grab("doi"),
        "source": grab("source"),
        "category": grab("category"),
        "sentences": [],
    }

    # 按段落切，保留段落内顺序（位置特征要用）
    paras = re.findall(r"<paragraph>(.*?)</paragraph>", raw, re.S)
    for p_i, para in enumerate(paras):
        for m in re.finditer(r"<sentence>(.*?)</sentence>", para, re.S):
            blk = m.group(1)
            sid = re.search(r"<sentenceID>(.*?)</sentenceID>", blk, re.S)
            txt = re.search(r"<text>(.*?)</text>", blk, re.S)
            stp = re.search(r"<step>(.*?)</step>", blk, re.S)
            if not (txt and stp):
                continue
            step = unescape(stp.group(1))
            doc["sentences"].append({
                "id": unescape(sid.group(1)) if sid else "",
                "text": unescape(txt.group(1)),
                "step": step,
                "move": step[0],
                "para_idx": p_i,
            })

    # 句在全文中的相对位置 0.0~1.0
    n = len(doc["sentences"])
    for i, s in enumerate(doc["sentences"]):
        s["pos"] = round(i / (n - 1), 4) if n > 1 else 0.0
    return doc


def main():
    files = sorted(glob.glob(os.path.join(SRC, "*.xml")))
    if len(files) != 50:
        raise SystemExit(f"需要 50 个 CaRS-50 XML，找到 {len(files)} 个。请先导入官方 ZIP：{SRC}")
    docs = [parse_one(f) for f in files]
    if any(not d["doc"] or not d["sentences"] for d in docs):
        raise SystemExit("存在缺少文档 ID 或句子标注的 XML。")

    n_sent = sum(len(d["sentences"]) for d in docs)
    if n_sent != 1297:
        raise SystemExit(f"CaRS-50 V1 应有 1297 句，解析到 {n_sent} 句。")
    moves = {}
    steps = {}
    for d in docs:
        for s in d["sentences"]:
            moves[s["move"]] = moves.get(s["move"], 0) + 1
            steps[s["step"]] = steps.get(s["step"], 0) + 1

    out = {
        "meta": {
            "name": "CaRS-50",
            "doi": "10.17632/kwr9s5c4nk.1",
            "licence": "CC BY 4.0",
            "citation": "Lam, C. & Nnamoko, N. (2025). CaRS-50 Dataset: Annotated corpus of "
                        "rhetorical Moves and Steps in 50 article introductions. Mendeley Data, V1.",
            "n_docs": len(docs),
            "n_sentences": n_sent,
            "move_counts": dict(sorted(moves.items())),
            "step_counts": dict(sorted(steps.items())),
            "step_desc": STEP_DESC,
        },
        "docs": docs,
    }
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    print(f"docs={len(docs)}  sentences={n_sent}")
    print("moves:", out["meta"]["move_counts"])
    print("steps:", out["meta"]["step_counts"])
    for mv, c in sorted(moves.items()):
        print(f"  Move {mv}: {c:4d}  ({c / n_sent * 100:.1f}%)")
    print(f"-> {OUT}")


if __name__ == "__main__":
    main()
