"""训练 MoveLens 语步分类器

设计要点
--------
1. 自建 TF-IDF（不用 sklearn 的 TfidfVectorizer）：分词规则完全可控，
   词表和权重导出到 JSON 和 JS，供浏览器推理及一致性核对。
2. GroupKFold 按文档分组：同一篇引言的句子高度相关，随机折会高估准确率。
3. class_weight='balanced'：M2（指出缺口）只占 10.8%，不加权会被多数类吞掉。
4. 额外特征用位置 / 句长 / 引用密度 / 规则词表——这些与学科无关，
   是跨领域泛化的主要来源。
5. 规则特征单独做消融，验证它对 M2 recall 的贡献。

输出
----
../web/model.json   浏览器推理用的全部权重
metrics.json        评估明细（写进作业文档用）
"""
import json
import math
import os
import re
from collections import Counter

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.join(HERE, "..", "data", "corpus.json")
OUT_MODEL = os.path.join(HERE, "..", "web", "model.json")
OUT_METRICS = os.path.join(HERE, "metrics.json")

SEED = 42
TOKEN_RE = re.compile(r"\w{2,}", re.UNICODE)   # 与 JS 端 /[\p{L}\p{N}_]{2,}/gu 对齐

# ---------------------------------------------------------------- 词表
GAP_MARKERS = [
    "however", "but", "yet", "although", "despite", "nevertheless", "nonetheless",
    "little is known", "little attention", "little effort", "little research",
    "few studies", "few investigations", "few reports", "rarely", "seldom",
    "remains unclear", "remain unclear", "remains unknown", "remains poorly",
    "poorly understood", "not well understood", "little understood", "unclear",
    "lack of", "lacks", "lacking", "limited", "scarcity", "paucity", "insufficient",
    "has not been", "have not been", "no study", "no studies", "no evidence",
    "to date", "hitherto", "overlooked", "neglected", "understudied",
    "gap", "gaps", "problematic", "challenge", "challenges", "difficulty",
    "difficulties", "inconsistent", "controversial", "debated", "disputed",
    "remain to be", "remains to be", "not yet", "little is", "far from",
]
PURPOSE_MARKERS = [
    "this study", "this paper", "this article", "this work", "this research",
    "we present", "we propose", "we report", "we investigated", "we examined",
    "we show", "we demonstrate", "we aimed", "we sought", "we explored",
    "our study", "our paper", "our findings", "our results",
    "the aim of", "the purpose of", "the goal of", "the objective of",
    "in this paper", "in this study", "here we", "here, we",
    "to address this", "to fill this", "in order to", "aimed to", "aims to",
    "the present study", "current study", "we therefore", "to test", "to investigate",
]
REVIEW_MARKERS = [
    "has been shown", "have been shown", "been demonstrated", "been reported",
    "been found", "studies have", "previous studies", "earlier studies",
    "it is well known", "it is known", "widely", "well established",
    "important", "essential", "critical", "crucial", "fundamental",
    "play a role", "plays a role", "is a major", "are major",
]
CITE_RE = re.compile(r"\[\s*\d+\s*\]|\(\s*[A-Z][A-Za-z\-']*\s*(?:et al\.?)?\s*,?\s*\d{4}\s*\)")


def tokenize(text):
    return TOKEN_RE.findall(text.lower())


def ngrams(tokens, n_max=2):
    out = list(tokens)
    for n in range(2, n_max + 1):
        for i in range(len(tokens) - n + 1):
            out.append(" ".join(tokens[i:i + n]))
    return out


def count_markers(text, markers):
    t = " " + text.lower() + " "
    return sum(1 for m in markers if m in t)


def extra_feats(sent):
    """与学科无关的结构性特征"""
    pos = sent["pos"]
    words = len(tokenize(sent["text"]))
    cites = len(CITE_RE.findall(sent["text"]))
    g = count_markers(sent["text"], GAP_MARKERS)
    p = count_markers(sent["text"], PURPOSE_MARKERS)
    return [
        pos,
        pos * pos,
        min(words / 50.0, 1.0),
        min(cites / 3.0, 1.0),
        1.0 if g > 0 else 0.0,
        min(g / 3.0, 1.0),
        1.0 if p > 0 else 0.0,
        min(p / 3.0, 1.0),
        1.0 if count_markers(sent["text"], REVIEW_MARKERS) > 0 else 0.0,
    ]


def build_vocab(sents, min_df=2, n_max=2):
    df = Counter()
    for s in sents:
        for t in set(ngrams(tokenize(s["text"]), n_max)):
            df[t] += 1
    terms = sorted(t for t, c in df.items() if c >= min_df)
    return {t: i for i, t in enumerate(terms)}, df


def tfidf_row(text, vocab, idf, n_max=2):
    """返回 L2 归一化的稀疏行（dict: idx -> value）"""
    cnt = Counter(ngrams(tokenize(text), n_max))
    row, norm2 = {}, 0.0
    for t, c in cnt.items():
        j = vocab.get(t)
        if j is None:
            continue
        v = c * idf[j]
        row[j] = v
        norm2 += v * v
    if norm2 > 0:
        k = 1.0 / math.sqrt(norm2)
        for j in row:
            row[j] *= k
    return row


def to_matrix(rows, extras, n_vocab, w_extra):
    X = np.zeros((len(rows), n_vocab + len(extras[0])), dtype=np.float64)
    for i, r in enumerate(rows):
        for j, v in r.items():
            X[i, j] = v
        X[i, n_vocab:] = np.asarray(extras[i]) * w_extra
    return X


# ---------------------------------------------------------------- 评估
def prf(y_true, y_pred, labels):
    out = {}
    for lb in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lb and p == lb)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lb and p == lb)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lb and p != lb)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        out[lb] = {"precision": round(prec, 4), "recall": round(rec, 4),
                   "f1": round(f1, 4), "support": tp + fn}
    return out


def macro_f1(per_class):
    return round(sum(v["f1"] for v in per_class.values()) / len(per_class), 4)


def confusion(y_true, y_pred, labels):
    m = {t: {p: 0 for p in labels} for t in labels}
    for t, p in zip(y_true, y_pred):
        m[t][p] += 1
    return m


def cv_eval(sents, labels, groups, cfg, C, w_extra, min_df=2, split_by=None,
            tfidf_on=True):
    """按文档分组的 5 折交叉验证，返回 out-of-fold 预测

    tfidf_on=False 时只用领域无关特征（位置/句长/引用/规则词表），
    用于验证"离开生物学词汇后还剩多少判别力"——这决定跨学科可用性。
    split_by 给出分组键（默认文档 id；可换成学科类别做留一类别交叉验证）。
    """
    key = split_by if split_by is not None else groups
    n_splits = min(5, len(set(key)))
    gkf = GroupKFold(n_splits=n_splits)
    oof = [None] * len(sents)
    for tr, te in gkf.split(sents, labels, key):
        tr_sents = [sents[i] for i in tr]
        vocab, df = build_vocab(tr_sents, min_df, cfg["n_max"])
        if not tfidf_on:
            vocab = {}
        N = len(tr_sents)
        idf = np.array([math.log((1 + N) / (1 + df[t])) + 1.0 for t in vocab]) if vocab else np.array([])
        rows_tr = [tfidf_row(s["text"], vocab, idf, cfg["n_max"]) for s in tr_sents]
        ex_tr = [extra_feats(s) for s in tr_sents]
        X_tr = to_matrix(rows_tr, ex_tr, len(vocab), w_extra)
        clf = LogisticRegression(C=C, class_weight="balanced", max_iter=3000,
                                 random_state=SEED)
        clf.fit(X_tr, [labels[i] for i in tr])

        te_sents = [sents[i] for i in te]
        rows_te = [tfidf_row(s["text"], vocab, idf, cfg["n_max"]) for s in te_sents]
        ex_te = [extra_feats(s) for s in te_sents]
        X_te = to_matrix(rows_te, ex_te, len(vocab), w_extra)
        pred = clf.predict(X_te)
        for i, p in zip(te, pred):
            oof[i] = p
    return oof


# ---------------------------------------------------------------- 主流程
def main():
    data = json.load(open(CORPUS, encoding="utf-8"))
    docs = data["docs"]
    sents, labels, groups, steps, cats = [], [], [], [], []
    for d in docs:
        for s in d["sentences"]:
            sents.append(s)
            labels.append(s["move"])
            steps.append(s["step"])
            groups.append(d["doc"])
            cats.append(d["category"])
    print(f"sentences={len(sents)}  docs={len(set(groups))}")
    print("move dist:", dict(Counter(labels)))

    cfg = {"n_max": 2, "min_df": 2}
    classes = ["1", "2", "3"]

    print("\n=== 5-fold GroupKFold 超参搜索（move 级）===")
    best = None
    trials = []
    for w_extra in [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]:
        for C in [0.5, 1.0, 3.0, 10.0]:
            oof = cv_eval(sents, labels, groups, cfg, C, w_extra)
            acc = sum(1 for t, p in zip(labels, oof) if t == p) / len(labels)
            pc = prf(labels, oof, classes)
            mf1 = macro_f1(pc)
            trials.append({"C": C, "w_extra": w_extra, "acc": round(acc, 4),
                           "macro_f1": mf1, "m2_recall": pc["2"]["recall"],
                           "m2_precision": pc["2"]["precision"],
                           "m2_f1": pc["2"]["f1"]})
            print(f"  C={C:<5} w_extra={w_extra:<4} acc={acc:.4f} "
                  f"macroF1={mf1:.4f} M2_P={pc['2']['precision']:.4f} "
                  f"M2_R={pc['2']['recall']:.4f} M2_F1={pc['2']['f1']:.4f}")
            # 选型：整体质量 + M2 的 F1（M2 是产品最关心的类，要兼顾精确率与召回率）
            score = mf1 + 0.5 * pc["2"]["f1"]
            if best is None or score > best["score"]:
                best = {"score": score, "C": C, "w_extra": w_extra,
                        "acc": round(acc, 4), "macro_f1": mf1,
                        "per_class": pc, "oof": oof}

    print(f"\n最佳: C={best['C']} w_extra={best['w_extra']} "
          f"acc={best['acc']} macroF1={best['macro_f1']}")

    print("\n=== 消融 A：w_extra=0（纯 TF-IDF，无位置/规则特征）===")
    oof_plain = cv_eval(sents, labels, groups, cfg, best["C"], 0.0)
    acc_plain = sum(1 for t, p in zip(labels, oof_plain) if t == p) / len(labels)
    pc_plain = prf(labels, oof_plain, classes)
    print(f"  acc={acc_plain:.4f} macroF1={macro_f1(pc_plain):.4f} "
          f"M2_R={pc_plain['2']['recall']:.4f} M2_F1={pc_plain['2']['f1']:.4f}")

    print("\n=== 消融 B：只用领域无关特征（位置/句长/引用/规则词表，无 TF-IDF）===")
    oof_dg = cv_eval(sents, labels, groups, cfg, best["C"], 1.0, tfidf_on=False)
    acc_dg = sum(1 for t, p in zip(labels, oof_dg) if t == p) / len(labels)
    pc_dg = prf(labels, oof_dg, classes)
    print(f"  acc={acc_dg:.4f} macroF1={macro_f1(pc_dg):.4f} "
          f"M2_P={pc_dg['2']['precision']:.4f} M2_R={pc_dg['2']['recall']:.4f} "
          f"M2_F1={pc_dg['2']['f1']:.4f}")

    print("\n=== 跨子领域泛化：留一学科类别交叉验证 ===")
    oof_loco = cv_eval(sents, labels, cats, cfg, best["C"], best["w_extra"],
                       split_by=cats)
    acc_loco = sum(1 for t, p in zip(labels, oof_loco) if t == p) / len(labels)
    pc_loco = prf(labels, oof_loco, classes)
    print(f"  acc={acc_loco:.4f} macroF1={macro_f1(pc_loco):.4f} "
          f"M2_R={pc_loco['2']['recall']:.4f} M2_F1={pc_loco['2']['f1']:.4f}")
    print("  (5 个类别全部是生物学，这只是跨子领域代理指标；"
          "跨到人文社科必然更差)")

    maj = Counter(labels).most_common(1)[0][0]
    acc_maj = sum(1 for t in labels if t == maj) / len(labels)
    print(f"\n多数类基线（全猜 Move {maj}）: acc={acc_maj:.4f}")

    cm = confusion(labels, best["oof"], classes)
    print("\n混淆矩阵 (行=真实, 列=预测):")
    print("      " + "  ".join(f"M{c:>2}" for c in classes))
    for t in classes:
        print(f"  M{t}  " + "  ".join(f"{cm[t][p]:>3}" for p in classes))

    print("\n=== step 级（10 类，丢弃 3d）===")
    keep = [i for i, s in enumerate(steps) if s != "3d"]
    s2 = [sents[i] for i in keep]
    y2 = [steps[i] for i in keep]
    g2 = [groups[i] for i in keep]
    oof2 = cv_eval(s2, y2, g2, cfg, best["C"], best["w_extra"])
    acc2 = sum(1 for t, p in zip(y2, oof2) if t == p) / len(y2)
    cls2 = sorted(set(y2))
    pc2 = prf(y2, oof2, cls2)
    print(f"  acc={acc2:.4f} macroF1={macro_f1(pc2):.4f}")
    for lb in cls2:
        print(f"    {lb}: P={pc2[lb]['precision']:.3f} R={pc2[lb]['recall']:.3f} "
              f"F1={pc2[lb]['f1']:.3f} n={pc2[lb]['support']}")

    vocab, df = build_vocab(sents, cfg["min_df"], cfg["n_max"])
    N = len(sents)
    idf = np.array([math.log((1 + N) / (1 + df[t])) + 1.0 for t in vocab])
    rows = [tfidf_row(s["text"], vocab, idf, cfg["n_max"]) for s in sents]
    extras = [extra_feats(s) for s in sents]
    X = to_matrix(rows, extras, len(vocab), best["w_extra"])
    final = LogisticRegression(C=best["C"], class_weight="balanced", max_iter=3000,
                               random_state=SEED)
    final.fit(X, labels)
    train_acc = (final.predict(X) == np.array(labels)).mean()
    print(f"\n最终模型: vocab={len(vocab)} 特征={X.shape[1]} 训练集acc={train_acc:.4f}")

    top_terms = {}
    inv = {i: t for t, i in vocab.items()}
    for ci, c in enumerate(final.classes_):
        w = final.coef_[ci][:len(vocab)]
        idx = np.argsort(w)[::-1][:18]
        top_terms[c] = [inv[int(i)] for i in idx]
    print("\n各类别高权重词:")
    for c, ts in top_terms.items():
        print(f"  Move {c}: {', '.join(ts[:12])}")

    os.makedirs(os.path.dirname(OUT_MODEL), exist_ok=True)

    # 领域无关模型：只用 9 个结构/规则特征，不含任何词汇表
    X_dg = np.asarray(extras, dtype=np.float64)
    clf_dg = LogisticRegression(C=best["C"], class_weight="balanced", max_iter=3000,
                                random_state=SEED)
    clf_dg.fit(X_dg, labels)
    acc_dg_train = (clf_dg.predict(X_dg) == np.array(labels)).mean()
    print(f"领域无关模型: 特征={X_dg.shape[1]} 训练集acc={acc_dg_train:.4f}")

    model = {
        "meta": {
            "name": "MoveLens move classifier",
            "trained_on": "CaRS-50 (Lam & Nnamoko 2025, CC BY 4.0, doi:10.17632/kwr9s5c4nk.1)",
            "domain": "biology (BioRxiv) research article introductions",
            "n_train_sentences": N,
            "n_train_docs": len(set(groups)),
            "cv": "5-fold GroupKFold by document",
            "cv_accuracy": best["acc"],
            "cv_macro_f1": best["macro_f1"],
            "structural_only_cv_accuracy": round(acc_dg, 4),
        },
        "classes": [str(c) for c in final.classes_],
        "markers": {
            "gap": GAP_MARKERS,
            "purpose": PURPOSE_MARKERS,
            "review": REVIEW_MARKERS,
        },
        "extra_names": ["pos", "pos2", "len", "cite", "gap_any", "gap_cnt",
                        "purpose_any", "purpose_cnt", "review_any"],
        "models": {
            "full": {
                "desc": "TF-IDF(1-2gram) + 结构特征",
                "n_vocab": len(vocab),
                "vocab": vocab,
                "idf": [round(float(v), 6) for v in idf],
                "coef": [[round(float(v), 6) for v in row] for row in final.coef_],
                "intercept": [round(float(v), 6) for v in final.intercept_],
                "w_extra": best["w_extra"],
                "n_max": cfg["n_max"],
            },
            "structural": {
                "desc": "仅结构特征（位置/句长/引用/规则词表），不含词汇表，跨学科更稳",
                "n_vocab": 0,
                "vocab": {},
                "idf": [],
                "coef": [[round(float(v), 6) for v in row] for row in clf_dg.coef_],
                "intercept": [round(float(v), 6) for v in clf_dg.intercept_],
                "w_extra": 1.0,
                "n_max": cfg["n_max"],
            },
        },
    }
    json.dump(model, open(OUT_MODEL, "w", encoding="utf-8"), ensure_ascii=False)
    size_kb = os.path.getsize(OUT_MODEL) / 1024

    # 同时导出 model.js：file:// 协议下 fetch 会被 CORS 拦截，
    # 用 <script> 引入才能让"双击 index.html 离线运行"成立。
    js_path = OUT_MODEL.replace(".json", ".js")
    with open(js_path, "w", encoding="utf-8") as fh:
        fh.write("/* 自动生成，勿手改。来源 train/train_move_clf.py */\n")
        fh.write("window.MOVELENS_MODEL = ")
        json.dump(model, fh, ensure_ascii=False)
        fh.write(";\n")
    print(f"\n-> {os.path.normpath(OUT_MODEL)}  ({size_kb:.0f} KB)")
    print(f"-> {os.path.normpath(js_path)}  ({os.path.getsize(js_path) / 1024:.0f} KB)")

    metrics = {
        "dataset": data["meta"],
        "split": "5-fold GroupKFold by document (no sentence leakage)",
        "selection": {"C": best["C"], "w_extra": best["w_extra"],
                      "criterion": "macro-F1 + 0.5 * M2 F1"},
        "move_level": {
            "accuracy": best["acc"],
            "macro_f1": best["macro_f1"],
            "per_class": best["per_class"],
            "confusion_matrix": cm,
            "classes": classes,
        },
        "ablation_no_extra_features": {
            "accuracy": round(acc_plain, 4),
            "macro_f1": macro_f1(pc_plain),
            "per_class": pc_plain,
        },
        "ablation_domain_general_only": {
            "note": "使用位置、句长、引用和预设标记词，省略 TF-IDF 特征",
            "accuracy": round(acc_dg, 4),
            "macro_f1": macro_f1(pc_dg),
            "per_class": pc_dg,
        },
        "leave_one_category_out": {
            "note": "5 个类别均为生物学子领域，仅作跨子领域代理指标",
            "accuracy": round(acc_loco, 4),
            "macro_f1": macro_f1(pc_loco),
            "per_class": pc_loco,
        },
        "majority_baseline_accuracy": round(acc_maj, 4),
        "step_level": {
            "accuracy": round(acc2, 4),
            "macro_f1": macro_f1(pc2),
            "per_class": pc2,
            "dropped": ["3d (n=1)"],
        },
        "hyperparam_trials": trials,
        "top_terms": top_terms,
        "final_model": {"vocab": len(vocab), "n_features": int(X.shape[1]),
                        "train_accuracy": round(float(train_acc), 4),
                        "json_size_kb": round(size_kb, 1)},
        "structural_model": {"n_features": int(X_dg.shape[1]),
                             "train_accuracy": round(float(acc_dg_train), 4),
                             "cv_accuracy": round(acc_dg, 4)},
        "step_level_note": "step 级 macro-F1 仅 0.32，2c/2d 近乎不可用；"
                           "产品只上线 move 级预测，step 由规则词表提示，不做模型预测",
        "reference_baseline": {
            "source": "Cotos & Pendar (2016), CALICO Journal, doi:10.1558/cj.v33i1.27047",
            "move_accuracy": 0.726, "step_accuracy": 0.729,
            "setup": "Research Writing Tutor 独立跨学科语料，SVM + unigram/trigram，10 折交叉验证",
        },
    }
    json.dump(metrics, open(OUT_METRICS, "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"-> {os.path.normpath(OUT_METRICS)}")


if __name__ == "__main__":
    main()
