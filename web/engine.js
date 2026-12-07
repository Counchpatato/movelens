/* MoveLens 推理引擎
 * 与 train/train_move_clf.py 使用相同的特征定义：
 *   分词  /[\p{L}\p{N}_]{2,}/gu  ==  Python re.compile(r"\w{2,}", re.UNICODE)
 *   n-gram 1..n_max，TF-IDF 后 L2 归一化
 *   额外特征 9 维，顺序与 extra_names 一致
 */
(function (global) {
  'use strict';

  var TOKEN_RE = /[\p{L}\p{N}_]{2,}/gu;
  var CITE_RE = /\[\s*\d+\s*\]|\(\s*[A-Z][A-Za-z\-']*\s*(?:et al\.?)?\s*,?\s*\d{4}\s*\)/g;

  // 句末缩写保护：这些词后面的句点不切句。
  // 分两组：ANY 组大小写都保护；LOWER 组只保护小写形式。
  // 原因：像 ca / no / min 这类词，大写形式（CA / NO / MIN）出现在句末时
  // 往往是真正的句子边界，忽略大小写会把两句粘在一起。
  var ABBR_ANY = ['et al', 'e.g', 'i.e', 'vs', 'cf', 'fig', 'figs', 'eq', 'eqs',
    'dr', 'prof', 'mr', 'ms', 'mrs', 'inc', 'ltd', 'jr', 'sr',
    'ph.d', 'm.d', 'b.a', 'm.a', 'phd', 'et'];
  var ABBR_LOWER = ['ca', 'viz', 'etc', 'vol', 'pp', 'ch', 'sec', 'ref',
    'refs', 'suppl', 'ed', 'eds', 'trans', 'rev', 'min', 'max', 'avg', 'std',
    'approx', 'sp', 'spp', 'var', 'ver', 'al', 'seq', 'st'];
  var SENTENCE_START = /^\s+(?:["“‘(]\s*)?(?:I|It|They|We|He|She|This|That|These|Those|The|However|Moreover|Therefore|Nevertheless|In|Our|Next|Participants)\b/;

  var PH = '\u0000';   // 句点占位符
  var SENT = '\u0001'; // 句界标记

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function protect(text) {
    var out = text;
    // 大写字母缩写内部的点始终保留。遇到常见句首词时，末尾的点可作句界。
    out = out.replace(/\b(?:[A-Z]\.){2,}/g, function (m, offset, source) {
      var rest = source.slice(offset + m.length);
      var endsSentence = SENTENCE_START.test(rest) || /^["”’»]/.test(rest);
      return m.slice(0, -1).replace(/\./g, PH) + (endsSentence ? '.' : PH);
    });
    out = out.replace(new RegExp('\\b(' + ABBR_ANY.map(esc).join('|') + ')\\.', 'gi'),
      function (m) { return m.slice(0, -1) + PH; });
    out = out.replace(new RegExp('\\b(' + ABBR_LOWER.map(esc).join('|') + ')\\.', 'g'),
      function (m) { return m.slice(0, -1) + PH; });
    // "no." 只在后面跟数字时才算缩写（No. 5 / no. 3）；
    // "The answer is no." 是真句末，必须切开。
    out = out.replace(/\b([Nn]o)\.(?=\s*\d)/g, '$1' + PH);
    // 首字母和物种缩写。选项、分组等单字母标签仍可位于句末。
    out = out.replace(/(?<!\u0000)\b([A-Z])\.(?=\s+[A-Za-z])/g, function (m, letter, offset, source) {
      var label = /\b(?:option|group|panel|figure|table|condition|version|appendix|section)\s+$/i;
      return label.test(source.slice(0, offset)) ? m : letter + PH;
    });
    // 小数与版本号：3.14 / 2.0
    out = out.replace(/(\d)\.(\d)/g, '$1' + PH + '$2');
    // 省略号
    out = out.replace(/\.{3,}/g, function (m) { return PH.repeat(m.length); });
    return out;
  }

  function restore(s) { return s.split(PH).join('.'); }

  /** 切句，返回 [{text, para}]，para 为段落序号 */
  function splitSentences(text) {
    var out = [];
    var paras = text.replace(/\r\n/g, '\n').split(/\n\s*\n/);
    for (var p = 0; p < paras.length; p++) {
      var para = paras[p].replace(/\s*\n\s*/g, ' ').trim();
      if (!para) continue;
      var g = protect(para);
      // 句界 = 句末标点 + 可选的方括号引用 + 空白。
      // 两处细节：
      //   1) 允许 "cells.[1-7]" 这种句点后紧跟引用标记，否则整句会被吞掉
      //   2) 不在"括号引用 + 句点"前切——"(Anderegg et al. 2022)." 属于前一句。
      //      但 "(2) Can AF/AFm..." 这种编号问句必须切开，所以只拦"括号后紧跟句点"的形态。
      g = g.replace(/([.!?]["'”’»]*)(\s*\[[^\]]{1,30}\])?(\s+)(?!\([^()]{0,60}\)\.)/g,
        function (m, punct, br, sp) { return punct + (br || '') + sp + SENT; });
      var parts = g.split(SENT);
      for (var i = 0; i < parts.length; i++) {
        var s = restore(parts[i]).trim();
        if (s) out.push({ text: s, para: p });
      }
    }
    return out;
  }

  function tokenize(text) {
    return text.toLowerCase().match(TOKEN_RE) || [];
  }

  function ngrams(tokens, nMax) {
    var out = tokens.slice();
    for (var n = 2; n <= nMax; n++) {
      for (var i = 0; i + n <= tokens.length; i++) {
        out.push(tokens.slice(i, i + n).join(' '));
      }
    }
    return out;
  }

  function countMarkers(text, markers) {
    var t = ' ' + text.toLowerCase() + ' ';
    var c = 0;
    for (var i = 0; i < markers.length; i++) if (t.indexOf(markers[i]) !== -1) c++;
    return c;
  }

  /** 9 维额外特征，顺序必须与 model.extra_names 一致 */
  function extraFeats(sentText, pos, markers) {
    var words = tokenize(sentText).length;
    var cites = (sentText.match(CITE_RE) || []).length;
    var g = countMarkers(sentText, markers.gap);
    var pu = countMarkers(sentText, markers.purpose);
    return [
      pos,
      pos * pos,
      Math.min(words / 50, 1),
      Math.min(cites / 3, 1),
      g > 0 ? 1 : 0,
      Math.min(g / 3, 1),
      pu > 0 ? 1 : 0,
      Math.min(pu / 3, 1),
      countMarkers(sentText, markers.review) > 0 ? 1 : 0
    ];
  }

  /** TF-IDF 稀疏行：Map<idx, value>，已 L2 归一化 */
  function tfidfRow(text, m) {
    var cnt = new Map();
    var grams = ngrams(tokenize(text), m.n_max);
    for (var i = 0; i < grams.length; i++) {
      cnt.set(grams[i], (cnt.get(grams[i]) || 0) + 1);
    }
    var row = new Map(), norm2 = 0;
    cnt.forEach(function (c, term) {
      if (!Object.hasOwn(m.vocab, term)) return;
      var j = m.vocab[term];
      var v = c * m.idf[j];
      row.set(j, v);
      norm2 += v * v;
    });
    if (norm2 > 0) {
      var k = 1 / Math.sqrt(norm2);
      row.forEach(function (v, j) { row.set(j, v * k); });
    }
    return row;
  }

  /** 线性打分 -> softmax 概率 */
  function scoresToProbs(scores) {
    var mx = Math.max.apply(null, scores);
    var ex = scores.map(function (s) { return Math.exp(s - mx); });
    var sum = ex.reduce(function (a, b) { return a + b; }, 0);
    return ex.map(function (e) { return e / sum; });
  }

  /** 单模型对一句预测 */
  function predictOne(sentText, pos, m, markers, classes) {
    var scores = m.intercept.slice();
    var feats = extraFeats(sentText, pos, markers);
    for (var c = 0; c < classes.length; c++) {
      var s = m.intercept[c];
      if (m.n_vocab > 0) {
        var row = tfidfRow(sentText, m);
        row.forEach(function (v, j) { s += m.coef[c][j] * v; });
      }
      for (var k = 0; k < feats.length; k++) {
        s += m.coef[c][m.n_vocab + k] * feats[k] * m.w_extra;
      }
      scores[c] = s;
    }
    var probs = scoresToProbs(scores);
    var best = 0;
    for (var i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    return { move: classes[best], conf: probs[best], probs: probs, feats: feats };
  }

  /** 命中的规则词（用于向用户解释"为什么这么判"） */
  function hitMarkers(sentText, markers, key) {
    var t = ' ' + sentText.toLowerCase() + ' ';
    return markers[key].filter(function (m) { return t.indexOf(m) !== -1; });
  }

  /** 词汇覆盖率：全文 token 中有多少比例在训练词表里。 */
  function vocabCoverage(sents, m) {
    if (!m.n_vocab) return null;
    var total = 0, hit = 0;
    sents.forEach(function (s) {
      tokenize(s.text).forEach(function (t) {
        total++;
        if (Object.hasOwn(m.vocab, t)) hit++;
      });
    });
    return total ? hit / total : 0;
  }

  /**
   * 主入口
   * @param {string} text
   * @param {object} model  window.MOVELENS_MODEL
   * @returns {object} 分析结果
   */
  function analyze(text, model) {
    var sents = splitSentences(text);
    var n = sents.length;
    if (!n) return { sentences: [], n: 0 };

    var classes = model.classes;
    var markers = model.markers;
    var full = model.models.full, stru = model.models.structural;

    var items = sents.map(function (s, i) {
      var pos = n > 1 ? Math.round(i / (n - 1) * 10000) / 10000 : 0;
      var a = predictOne(s.text, pos, full, markers, classes);
      var b = predictOne(s.text, pos, stru, markers, classes);
      return {
        text: s.text,
        para: s.para,
        pos: pos,
        move: a.move,
        conf: a.conf,
        probs: a.probs,
        moveStructural: b.move,
        confStructural: b.conf,
        agree: a.move === b.move,
        feats: a.feats,
        gapHits: hitMarkers(s.text, markers, 'gap'),
        purposeHits: hitMarkers(s.text, markers, 'purpose'),
        reviewHits: hitMarkers(s.text, markers, 'review'),
        words: tokenize(s.text).length
      };
    });

    var cov = vocabCoverage(sents, full);

    // 语步统计
    var counts = { '1': 0, '2': 0, '3': 0 };
    var order = [];
    items.forEach(function (it) {
      counts[it.move]++;
      if (!order.length || order[order.length - 1] !== it.move) order.push(it.move);
    });
    var totalWords = items.reduce(function (a, it) { return a + it.words; }, 0);

    // 语步顺序异常：M3 出现在 M2 之前
    var firstM3 = order.indexOf('3'), firstM2 = order.indexOf('2');
    var orderIssue = firstM3 !== -1 && firstM2 !== -1 && firstM3 < firstM2;

    return {
      sentences: items,
      n: n,
      counts: counts,
      order: order,
      orderIssue: orderIssue,
      ratio: {
        '1': counts['1'] / n, '2': counts['2'] / n, '3': counts['3'] / n
      },
      totalWords: totalWords,
      vocabCoverage: cov,
      nAgree: items.filter(function (it) { return it.agree; }).length
    };
  }

  global.MLEngine = {
    splitSentences: splitSentences,
    tokenize: tokenize,
    ngrams: ngrams,
    extraFeats: extraFeats,
    tfidfRow: tfidfRow,
    predictOne: predictOne,
    analyze: analyze,
    countMarkers: countMarkers
  };
})(typeof window !== 'undefined' ? window : globalThis);
