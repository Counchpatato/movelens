/* MoveLens 界面逻辑 */
(function () {
  'use strict';

  var M = window.MOVELENS_MODEL;
  var E = window.MLEngine;
  var LEX = window.MLLex;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };

  var MOVE = {
    '1': { name: '建立研究领域', en: 'Establishing a territory', cls: 'm1' },
    '2': { name: '建立研究缺口', en: 'Establishing a niche', cls: 'm2' },
    '3': { name: '占据研究空间', en: 'Occupying the niche', cls: 'm3' }
  };

  // Step 提示：只给规则词表能支撑的判断，不做模型预测（step 级 macro-F1 仅 0.32）
  var STEP_HINT = {
    '1': [['1c', '回顾前人研究', ['has been shown', 'studies have', 'previous studies',
      'researchers have', 'et al', 'found that', 'demonstrated', 'reported']],
      ['1b', '主题概括', ['is a complex', 'has long', 'is one of the most', 'occupied',
        'important', 'essential', 'central']]],
    '2': [['2b', '指出缺口', ['little is known', 'few studies', 'little attention',
      'little effort', 'rarely', 'remains unknown', 'poorly understood',
      'no study', 'no studies', 'no evidence', 'has not been', 'have not been',
      'overlooked', 'neglected', 'understudied', 'gap', 'gaps', 'to date', 'not yet']],
      ['2a', '反驳已有观点', ['inconsistent with', 'contrary to', 'contradicts',
        'controversial', 'debated', 'disputed']],
      ['2c', '提出问题', ['remains unclear', 'open question', 'whether', 'research question']],
      ['2d', '延续传统', ['building on', 'continue', 'continues', 'extend', 'extends',
        'following', 'in line with']]],
    '3': [['3a', '陈述研究目的', ['the aim of', 'the purpose of', 'the goal of',
      'the objective of', 'aimed to', 'aims to', 'we aimed', 'we sought',
      'this study investigates', 'this study explores', 'this study examines',
      'to investigate', 'to explore', 'to examine', 'to test']],
      ['3b', '宣告本研究', ['this paper', 'this study', 'this article', 'this work',
      'in this paper', 'in this study', 'we present', 'we propose', 'we report',
      'we show', 'we demonstrate', 'here we', 'our study']],
      ['3c', '宣告主要发现', ['our results', 'our findings', 'we found', 'we show that',
      'results show', 'findings indicate', 'demonstrate that']]]
  };

  var TPL = {
    '2': [
      'However, little is known about <code>…</code>',
      'Few studies have examined <code>…</code>',
      'To date, no study has investigated <code>…</code>',
      'Previous research has largely overlooked <code>…</code>',
      'It remains unclear whether <code>…</code>',
      'This approach remains problematic because <code>…</code>'
    ],
    '1': [
      'Recent years have seen a surge of interest in <code>…</code>',
      '<code>X</code> has long been a central concern in <code>…</code>',
      'Previous studies have shown that <code>…</code>',
      'It is widely acknowledged that <code>…</code>'
    ],
    '3': [
      'This study therefore investigates <code>…</code>',
      'The aim of this paper is to <code>…</code>',
      'In this paper, we propose <code>…</code>',
      'We report the results of <code>…</code>'
    ]
  };

  var state = { result: null, sel: -1, tab: 'moves' };

  // ---------------------------------------------------------------- 初始化
  function init() {
    var box = $('exampleBtns');
    window.MLExamples.forEach(function (ex) {
      var b = document.createElement('button');
      b.textContent = ex.label;
      b.title = ex.expect;
      b.addEventListener('click', function () {
        $('input').value = ex.text;
        updateStat();
        analyze();
      });
      box.appendChild(b);
    });

    var mm = M.meta;
    $('modelBadges').innerHTML =
      badge('训练数据', 'CaRS-50 · 50 篇引言 · 1297 句') +
      badge('交叉验证', '按文档分组 5 折') +
      badge('语步准确率', (mm.cv_accuracy * 100).toFixed(1) + '%') +
      badge('macro-F1', mm.cv_macro_f1.toFixed(3)) +
      '<span class="badge warn"><b>生物学语料</b> · 人文社科效果待验证</span>';
    $('footMetrics').textContent =
      'accuracy=' + (mm.cv_accuracy * 100).toFixed(2) + '%  macro-F1=' +
      mm.cv_macro_f1.toFixed(3) + '  仅结构特征时 accuracy=' +
      (mm.structural_only_cv_accuracy * 100).toFixed(2) + '%';

    $('analyzeBtn').addEventListener('click', analyze);
    $('clearBtn').addEventListener('click', function () {
      $('input').value = '';
      updateStat();
      reset();
    });
    $('input').addEventListener('input', updateStat);

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () { switchTab(t.dataset.tab); });
    });
    updateStat();

    // 支持 #ex=good 这样的深链：老师点开链接直接看到某个示例的诊断结果。
    // 同时支持 #tab=diag 直接定位到某个页签。
    var h = (location.hash || '').replace(/^#/, '');
    var pm = {};
    h.split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (p.length === 2) pm[p[0]] = decodeURIComponent(p[1]);
    });
    if (pm.ex) {
      var ex = window.MLExamples.filter(function (e) { return e.key === pm.ex; })[0];
      if (ex) {
        $('input').value = ex.text;
        updateStat();
        analyze();
      }
    }
    if (pm.tab) switchTab(pm.tab);
  }

  function badge(k, v) {
    return '<span class="badge">' + esc(k) + ' <b>' + esc(v) + '</b></span>';
  }

  function switchTab(name) {
    state.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.dataset.tab === name);
    });
    ['Moves', 'Diag', 'Meta', 'Ai'].forEach(function (n) {
      $('tab' + n).hidden = (n.toLowerCase() !== name);
    });
  }

  function updateStat() {
    var txt = $('input').value;
    var words = (txt.trim().match(/\S+/g) || []).length;
    var sents = txt.trim() ? E.splitSentences(txt).length : 0;
    $('inputStat').textContent = words + ' 词 · ' + sents + ' 句';
    $('inputError').hidden = true;
  }

  function reset() {
    state.result = null;
    state.sel = -1;
    $('emptyMoves').hidden = false;
    $('movesContent').hidden = true;
    $('diagContent').innerHTML = '<div class="empty"><p>还没有内容。</p></div>';
    $('metaContent').innerHTML = '<div class="empty"><p>还没有内容。</p></div>';
    $('aiContent').innerHTML = '<div class="empty"><p>还没有内容。</p></div>';
  }

  // ---------------------------------------------------------------- 主流程
  function analyze() {
    var txt = $('input').value.trim();
    $('inputError').hidden = true;
    if (!txt) { reset(); return; }
    if (!/[A-Za-z]{2,}/.test(txt)) {
      reset();
      $('inputError').textContent = '请输入英文学术引言，或选择一个内置示例。';
      $('inputError').hidden = false;
      return;
    }
    var r = E.analyze(txt, M);
    if (!r.n) { reset(); return; }
    state.result = r;
    state.sel = -1;
    $('emptyMoves').hidden = true;
    $('movesContent').hidden = false;
    renderMoves();
    renderDiag();
    renderMeta();
    renderAi();
  }

  // ---------------------------------------------------------------- 语步标注
  function renderMoves() {
    var r = state.result;

    $('moveLegend').innerHTML = ['1', '2', '3'].map(function (k) {
      return '<span class="lg"><i style="background:var(--' + MOVE[k].cls + ')"></i>' +
        '<b>M' + k + '</b> ' + esc(MOVE[k].name) +
        ' <em>' + esc(MOVE[k].en) + '</em></span>';
    }).join('');

    var dis = r.n - r.nAgree;
    $('agreeNote').innerHTML = '两个模型（词汇模型 + 结构模型）在 <b>' + r.nAgree + ' / ' +
      r.n + '</b> 句上判断一致。' +
      (dis ? '有 <b>' + dis + '</b> 句不一致，已标为<b>需人工确认</b>。'
           : '全部一致，仍需结合上下文核对。') +
      ' 词汇覆盖率 <b>' + (r.vocabCoverage * 100).toFixed(0) + '%</b>（词元在训练词表中的命中比例）。';

    var html = r.sentences.map(function (s, i) {
      var low = !s.agree || s.conf < 0.5;
      return '<div class="sent ' + MOVE[s.move].cls + (i === state.sel ? ' sel' : '') +
        '" data-i="' + i + '">' +
        '<div class="tag"><b>M' + s.move + '</b><span>' +
        Math.round(s.conf * 100) + '%</span></div>' +
        '<div class="sent-text">' + esc(s.text) +
        (low ? '<br><span class="flag">需人工确认</span>' : '') +
        '</div></div>';
    }).join('');
    var box = $('annotated');
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.sent'), function (el) {
      el.addEventListener('click', function () {
        state.sel = parseInt(el.dataset.i, 10);
        renderMoves();
        renderDetail();
      });
    });
    renderDetail();
  }

  function renderDetail() {
    var box = $('sentDetail');
    var r = state.result;
    if (state.sel < 0 || !r) { box.hidden = true; return; }
    var s = r.sentences[state.sel];
    box.hidden = false;

    var hints = [];
    (STEP_HINT[s.move] || []).forEach(function (h) {
      var hit = h[2].filter(function (m) { return LEX.hit(s.text, m); });
      if (hit.length) hints.push({ step: h[0], name: h[1], hit: hit });
    });

    var chips = function (arr, empty) {
      if (!arr.length) return '<span class="chip none">' + empty + '</span>';
      return arr.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('');
    };

    box.innerHTML =
      '<h4>第 ' + (state.sel + 1) + ' 句 · 模型输出与语言线索</h4>' +
      '<p class="q">“' + esc(s.text) + '”</p>' +
      '<div class="row"><span>词汇模型</span><div><b>M' + s.move + '</b> ' +
      esc(MOVE[s.move].name) + '（' + Math.round(s.conf * 100) + '%）' +
      '<br><span style="color:var(--text-3)">概率：' +
      s.probs.map(function (p, i) { return 'M' + (i + 1) + ' ' + Math.round(p * 100) + '%'; }).join(' · ') +
      '</span></div></div>' +
      '<div class="row"><span>结构模型</span><div><b>M' + s.moveStructural + '</b> ' +
      esc(MOVE[s.moveStructural].name) + '（' + Math.round(s.confStructural * 100) + '%）' +
      (s.agree ? '' : ' <span class="flag">与词汇模型不一致</span>') + '</div></div>' +
      '<div class="row"><span>位置</span><div>全文第 ' + (state.sel + 1) + ' / ' + r.n +
      ' 句（相对位置 ' + s.pos.toFixed(2) + '）</div></div>' +
      '<div class="row"><span>缺口标记</span><div class="chips">' +
      chips(s.gapHits, '无') + '</div></div>' +
      '<div class="row"><span>目的标记</span><div class="chips">' +
      chips(s.purposeHits, '无') + '</div></div>' +
      '<div class="row"><span>综述标记</span><div class="chips">' +
      chips(s.reviewHits, '无') + '</div></div>' +
      (hints.length
        ? '<div class="row"><span>可能的 Step</span><div>' + hints.map(function (h) {
            return '<b>' + h.step + '</b> ' + esc(h.name) + '（命中 ' +
              h.hit.map(esc).join('、') + '）';
          }).join('<br>') + '</div></div>'
        : '<div class="row"><span>可能的 Step</span><div style="color:var(--text-3)">' +
          '没有命中明确的 Step 标记词，这一句只判到语步层</div></div>');
  }

  // ---------------------------------------------------------------- 结构诊断
  function renderDiag() {
    var r = state.result;
    var n = r.n;
    var m2 = r.counts['2'], m1 = r.counts['1'], m3 = r.counts['3'];
    var items = [];

    // 1) 缺语步
    if (m2 === 0) {
      items.push({
        lv: 'warn', h: '未识别到明确的研究缺口（Move 2）',
        p: '模型可能漏掉隐含或换一种说法表达的缺口。请核对背景和研究目的之间，是否说明了哪项问题仍待研究。'
      });
    } else if (m2 / n < 0.12 && n >= 6) {
      items.push({
        lv: 'warn', h: 'Move 2 篇幅偏少（' + m2 + ' 句，占 ' + Math.round(m2 / n * 100) + '%）',
        p: '请结合学科惯例核对缺口是否说清楚，例如读者能否看出这项问题为什么值得研究。'
      });
    } else {
      items.push({
        lv: 'ok', h: '识别到可能的 Move 2「建立研究缺口」',
        p: '模型标出了 ' + m2 + ' 句（占 ' + Math.round(m2 / n * 100) + '%）。请结合上下文核对这些句子是否确实界定了研究缺口。'
      });
    }

    if (m3 === 0) {
      items.push({
        lv: 'warn', h: '未识别到 Move 3「占据研究空间」',
        p: '请核对是否交代了本研究的目的、方法或主要发现。'
      });
    }
    if (m1 === 0) {
      items.push({
        lv: 'warn', h: '未识别到 Move 1「建立研究领域」',
        p: '请核对是否交代了研究背景、主题的重要性或相关研究。'
      });
    }

    // 2) 比例失衡
    if (m1 / n > 0.6) {
      items.push({
        lv: 'warn', h: '背景铺陈过多（Move 1 占 ' + Math.round(m1 / n * 100) + '%）',
        p: '本工具把 60% 设为自查提示线。请结合学科惯例，核对每段背景是否服务于研究问题。'
      });
    } else if (m1 / n > 0.5) {
      items.push({
        lv: 'warn', h: '背景略长（Move 1 占 ' + Math.round(m1 / n * 100) + '%）',
        p: '请核对背景、缺口和目的之间的衔接。比例仅供自查。'
      });
    }

    // 3) 顺序异常
    if (r.orderIssue) {
      items.push({
        lv: 'warn', h: '语步顺序提示：Move 3 先于 Move 2',
        p: '模型先识别到研究目的，再识别到缺口。请结合文章安排检查过渡是否清楚。'
      });
    } else if (r.order.join('') === '123') {
      items.push({
        lv: 'ok', h: '语步顺序符合 CARS 模型',
        p: '依次是 建立领域 → 指出缺口 → 占据空间，结构完整。'
      });
    }

    // 4) 模型分歧
    if (r.nAgree < r.n) {
      items.push({
        lv: 'warn', h: (r.n - r.nAgree) + ' 句两个模型判断不一致',
        p: '这些句子已标为「需人工确认」。请结合上下文核对两个模型各自的标注。'
      });
    }

    var missing = ['1', '2', '3'].filter(function (k) { return r.counts[k] === 0; });
    var tplHtml = missing.length
      ? '<div class="sub-h">核对时可参考的句型</div><div class="tpl"><ul>' +
        missing.map(function (k) {
          return TPL[k].map(function (t) { return '<li>' + t + '</li>'; }).join('');
        }).join('') + '</ul></div>'
      : '';

    $('diagContent').innerHTML =
      '<div class="cards">' +
      card('句子总数', n, '每句一个语步标签', '') +
      card('Move 2 预测数', m2, m2 === 0 ? '待人工核对' : '占 ' + Math.round(m2 / n * 100) + '%',
        m2 === 0 ? 'warn' : 'ok') +
      card('模型一致率', Math.round(r.nAgree / n * 100) + '%',
        r.nAgree + ' / ' + n + ' 句一致', r.nAgree === n ? 'ok' : 'warn') +
      card('词汇覆盖率', (r.vocabCoverage * 100).toFixed(0) + '%',
        '词元命中训练词表的比例', '') +
      '</div>' +
      '<div class="sub-h">语步占比</div>' +
      '<div class="ratio-bar">' +
      ['1', '2', '3'].map(function (k) {
        var pct = r.ratio[k] * 100;
        return pct > 0 ? '<div class="r' + k + '" style="width:' + pct + '%">' +
          (pct >= 9 ? 'M' + k + ' ' + Math.round(pct) + '%' : '') + '</div>' : '';
      }).join('') +
      '</div>' +
      '<div class="ratio-cap"><span>M1 建立领域 ' + Math.round(r.ratio['1'] * 100) +
      '%</span><span>M2 指出缺口 ' + Math.round(r.ratio['2'] * 100) +
      '%</span><span>M3 占据空间 ' + Math.round(r.ratio['3'] * 100) + '%</span></div>' +
      '<div class="sub-h">诊断</div>' +
      '<div class="diag-list">' + items.map(function (it) {
        return '<div class="diag ' + it.lv + '"><h4>' + esc(it.h) + '</h4><p>' +
          esc(it.p) + '</p></div>';
      }).join('') + '</div>' + tplHtml;
  }

  function card(k, v, d, lv) {
    return '<div class="card ' + (lv || '') + '"><div class="k">' + esc(k) +
      '</div><div class="v">' + esc(v) + '</div><div class="d">' + esc(d) + '</div></div>';
  }

  // ---------------------------------------------------------------- 元话语
  function renderMeta() {
    var txt = $('input').value;
    var words = (txt.trim().match(/\S+/g) || []).length;
    var per1k = function (c) { return c / words * 1000; };

    var inter = LEX.scanGroup(txt, LEX.INTERACTIVE);
    var actio = LEX.scanGroup(txt, LEX.INTERACTIONAL);

    var rows = [];
    [['Interactive 引导读者', inter, ['transitions', 'frame', 'endophoric', 'evidential', 'codegloss']],
      ['Interactional 作者立场', actio, ['hedge', 'booster', 'attitude', 'selfmention', 'engagement']]
    ].forEach(function (grp) {
      grp[1] && grp[2].forEach(function (k) {
        var c = grp[1].cats[k];
        rows.push({
          grp: grp[0], zh: c.meta.zh, en: c.meta.en, func: c.meta.func,
          n: c.count, dens: per1k(c.count), hits: c.hits
        });
      });
    });

    var totalAll = inter.total + actio.total;
    var maxD = Math.max.apply(null, rows.map(function (x) { return x.dens; }).concat([1]));

    var notes = [];
    var hd = actio.cats.hedge.count, bo = actio.cats.booster.count;
    var sm = actio.cats.selfmention.count;
    if (hd === 0 && words > 120) {
      notes.push({ lv: 'warn', h: '模糊限制语（hedges）为 0',
        p: '词表未命中 might / may / perhaps / likely 等表达。可以核对结论的措辞是否与证据强度相符。' });
    } else if (hd > 0 && bo === 0 && words > 120) {
      notes.push({ lv: 'ok', h: 'hedges 有 ' + hd + ' 处，boosters 为 0',
        p: '立场表达偏谨慎。如果你对自己的结论有把握，可以适当加一两个 boosters（如 clearly / indeed）增强说服力。' });
    } else if (bo > hd * 2 && bo >= 3) {
      notes.push({ lv: 'warn', h: '强调语（boosters）明显多于模糊限制语',
        p: 'boosters ' + bo + ' 处 vs hedges ' + hd + ' 处。语气偏强硬，容易被审稿人质疑「过度断言」。' });
    }
    if (sm === 0 && words > 120) {
      notes.push({ lv: 'ok', h: '未命中第一人称自我提及',
        p: '是否使用 we 或 our 取决于学科和写作目的。可以检查目的句是否清楚说明了研究者做什么。' });
    } else if (per1k(sm) > 30) {
      notes.push({ lv: 'warn', h: '自我提及密度偏高（每千词 ' + per1k(sm).toFixed(0) + ' 处）',
        p: 'I / we / our 等词在这段文字中出现较多。可结合学科惯例检查这些表达承担的功能。' });
    }
    if (!notes.length) {
      notes.push({ lv: 'ok', h: '当前未触发元话语提示',
        p: '词表只提供统计线索，具体功能需要结合句子语境判断。' });
    }

    $('metaContent').innerHTML =
      '<div class="cards">' +
      card('全文词数', words, '密度按每千词计算', '') +
      card('元话语总数', totalAll, '每千词 ' + per1k(totalAll).toFixed(1) + ' 处', '') +
      card('引导读者类', inter.total, '每千词 ' + per1k(inter.total).toFixed(1) + ' 处', '') +
      card('作者立场类', actio.total, '每千词 ' + per1k(actio.total).toFixed(1) + ' 处', '') +
      '</div>' +
      '<div class="sub-h">各类别密度（每千词）</div>' +
      '<div class="bars">' + rows.map(function (x) {
        return '<div class="bar-row"><div class="nm">' + esc(x.zh) + '</div>' +
          '<div class="bar-track"><div class="bar-fill' +
          (x.grp.indexOf('Interactional') === 0 ? ' m2' : '') +
          '" style="width:' + (x.dens / maxD * 100).toFixed(1) + '%"></div></div>' +
          '<div class="val">' + x.dens.toFixed(1) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="sub-h">命中明细</div>' +
      '<table><thead><tr><th>类别</th><th>功能</th>' +
      '<th class="num">次数</th><th class="num">每千词</th><th>命中的标记</th></tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr><td class="catname">' + esc(x.zh) +
          '<small>' + esc(x.en) + '</small></td><td>' + esc(x.func) +
          '</td><td class="num">' + x.n + '</td><td class="num">' + x.dens.toFixed(1) +
          '</td><td>' + (x.hits.length
            ? x.hits.map(function (h) {
                return '<span class="chip">' + esc(h.item) +
                  (h.count > 1 ? ' ×' + h.count : '') + '</span>';
              }).join(' ')
            : '<span class="chip none">无</span>') + '</td></tr>';
      }).join('') +
      '<tr class="total"><td>合计</td><td></td><td class="num">' + totalAll +
      '</td><td class="num">' + per1k(totalAll).toFixed(1) + '</td><td></td></tr>' +
      '</tbody></table>' +
      '<div class="sub-h">解读</div>' +
      '<div class="diag-list">' + notes.map(function (it) {
        return '<div class="diag ' + it.lv + '"><h4>' + esc(it.h) + '</h4><p>' +
          esc(it.p) + '</p></div>';
      }).join('') + '</div>' +
      '<p class="note" style="margin-top:14px">分类框架改编自 Hyland (2005)。' +
      'transitions 类已排除 and / so / while / since 这类几乎每句都出现的功能词，' +
      '否则该类计数会把其他类别淹掉。</p>';
  }

  // ---------------------------------------------------------------- 写作节奏
  function renderAi() {
    var txt = $('input').value;
    var sents = E.splitSentences(txt);
    var L = sents.map(function (s) { return (s.text.match(/\S+/g) || []).length; });
    var n = L.length;
    var mean = L.reduce(function (a, b) { return a + b; }, 0) / n;
    var sd = Math.sqrt(L.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / n);
    var burst = mean > 0 ? sd / mean : 0;

    // 句首重复率：前 3 词完全相同的句对比例
    var frequencies = new Map();
    var eligible = 0, repeatedPairs = 0;
    sents.forEach(function (s) {
      var words = s.text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
      if (words.length < 3) return;
      var head = words.slice(0, 3).join(' ');
      var seen = frequencies.get(head) || 0;
      repeatedPairs += seen;
      frequencies.set(head, seen + 1);
      eligible++;
    });
    var pairs = eligible * (eligible - 1) / 2;

    var hits = LEX.ALL_AI.filter(function (p) { return LEX.hit(txt, p); });

    var level, lvCls, desc;
    if (n < 3) {
      level = '句长样本较少'; lvCls = '';
      desc = '至少三句可查看句长变异度提示。';
    } else if (burst < 0.12) {
      level = '句长相近'; lvCls = 'warn';
      desc = '这段文字的句长变化较小。可检查是否需要调整长句和短句的搭配。';
    } else if (burst < 0.2) {
      level = '句长偏均匀'; lvCls = 'warn';
      desc = '句长变化偏小。可以试着在一段长句后面放一个短句，把节奏拉开。';
    } else {
      level = '句长变化较大'; lvCls = '';
      desc = '可检查图中最长的句子是否适合拆分。';
    }

    var maxL = Math.max.apply(null, L.concat([1]));
    var spark = L.map(function (x) {
      return '<div style="height:' + (x / maxL * 100).toFixed(0) + '%' +
        (x > mean * 1.35 ? '" class="hi' : '') + '" title="' + x + ' 词"></div>';
    }).join('');

    $('aiContent').innerHTML =
      '<div class="cards">' +
      card('句长变异度', n >= 3 ? burst.toFixed(3) : '—', level, lvCls) +
      card('平均句长', mean.toFixed(1) + ' 词', '标准差 ' + sd.toFixed(1), '') +
      card('句首重复率', pairs ? (repeatedPairs / pairs * 100).toFixed(0) + '%' : '—',
        pairs ? repeatedPairs + ' / ' + pairs + ' 对前三词相同' : '可比较的句子不足', '') +
      card('模板化表达', hits.length, '命中的短语种类', '') +
      '</div>' +
      (n >= 3 ? '<div class="sub-h">句长变异度（句长标准差 ÷ 平均句长）</div>' +
      '<div class="gauge"><div class="big">' + burst.toFixed(3) + '</div>' +
      '<div style="flex:1"><div class="scale"><div class="marker" style="left:' +
      Math.min(100, Math.max(0, (burst - 0.02) / 0.33 * 100)).toFixed(1) + '%"></div></div>' +
      '<div class="gauge-cap"><span>0.05</span><span>0.20</span><span>0.35</span></div></div></div>' : '') +
      '<div class="diag ' + lvCls + '"><h4>' + esc(level) + '</h4><p>' + esc(desc) + '</p></div>' +
      '<div class="sub-h">每句词数分布（橙色 = 明显长于平均的句子）</div>' +
      '<div class="spark">' + spark + '</div>' +
      '<div class="gauge-cap"><span>第 1 句</span><span>平均 ' + mean.toFixed(1) +
      ' 词</span><span>第 ' + n + ' 句</span></div>' +
      '<div class="sub-h">命中的模板化表达</div>' +
      (hits.length
        ? '<div class="chips">' + hits.map(function (h) {
            return '<span class="chip">' + esc(h) + '</span>';
          }).join('') + '</div>'
        : '<p class="note">未命中词表中的表达。</p>') +
      '<div class="ethics">' +
      '<p>这些统计用于修改写作节奏。句长和短语只能反映文本特征，文本来源需要独立证据。</p>' +
      '</div>';
  }

  init();
})();
