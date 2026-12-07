/* 元话语与模板化表达词表
 *
 * 元话语分类改编自 Hyland (2005) Metadiscourse: Exploring Interaction in Writing
 * 的十类框架。为避免高频功能词把指标淹掉，transitions 里排除了
 * and / so / while / since 这类几乎每句都出现的词（Hyland 原表包含）。
 */
(function (global) {
  'use strict';

  // interactive：引导读者
  var INTERACTIVE = {
    transitions: {
      zh: '过渡标记', en: 'Transitions',
      func: '表达分句之间的语义关系',
      items: ['in addition', 'but', 'thus', 'therefore', 'however', 'moreover',
        'furthermore', 'consequently', 'nevertheless', 'nonetheless', 'whereas',
        'although', 'as a result', 'on the other hand', 'in contrast',
        'similarly', 'likewise', 'hence', 'accordingly', 'besides', 'yet']
    },
    frame: {
      zh: '框架标记', en: 'Frame markers',
      func: '标示话语行为、顺序或文本阶段',
      items: ['finally', 'to conclude', 'my purpose is', 'the purpose of this',
        'first', 'second', 'third', 'firstly', 'secondly', 'in conclusion',
        'overall', 'to sum up', 'the remainder of', 'to begin with',
        'in the first place', 'this paper is organized', 'the present study']
    },
    endophoric: {
      zh: '内指标记', en: 'Endophoric markers',
      func: '指向文本的其他部分',
      items: ['see section', 'in section', 'see figure', 'see table', 'figure',
        'table', 'as noted above', 'as mentioned earlier', 'as discussed',
        'below', 'above', 'appendix']
    },
    evidential: {
      zh: '证据标记', en: 'Evidentials',
      func: '标明信息来源，建立作者对文献的掌控',
      items: ['according to', 'quoted', 'cited', 'cites', 'states', 'argues',
        'notes', 'et al', 'reported that', 'claimed that', 'suggested that',
        'proposed that', 'found that']
    },
    codegloss: {
      zh: '释义标记', en: 'Code glosses',
      func: '通过重述、举例或解释补充信息',
      items: ['in other words', 'e.g', 'i.e', 'namely', 'that is', 'specifically',
        'such as', 'for example', 'for instance', 'defined as', 'called',
        'referred to as', 'this means that', 'which means']
    }
  };

  // interactional：作者立场
  var INTERACTIONAL = {
    hedge: {
      zh: '模糊限制语', en: 'Hedges',
      func: '弱化承诺、开放对话',
      items: ['might', 'may', 'perhaps', 'possibly', 'likely', 'probably',
        'could', 'would', 'suggest', 'suggests', 'appear', 'appears', 'seem',
        'seems', 'tend', 'tends', 'approximately', 'roughly', 'almost', 'nearly',
        'somewhat', 'relatively', 'fairly', 'in most cases', 'in my opinion',
        'from my perspective', 'to some extent', 'it seems that', 'arguably',
        'presumably', 'in general', 'often', 'usually']
    },
    booster: {
      zh: '强调语', en: 'Boosters',
      func: '强化确定性、封闭对话',
      items: ['in fact', 'definitely', 'certainly', 'clearly', 'obviously',
        'undoubtedly', 'without doubt', 'it is clear that', 'indeed',
        'of course', 'surely', 'always', 'never', 'established',
        'we found', 'we proved', 'it is an established fact', 'no doubt',
        'beyond doubt', 'evident']
    },
    attitude: {
      zh: '态度标记', en: 'Attitude markers',
      func: '表达作者对命题的评价',
      items: ['unfortunately', 'fortunately', 'surprisingly', 'interestingly',
        'agree', 'disagree', 'appropriately', 'correctly', 'incorrectly',
        'dramatic', 'hopefully', 'remarkably', 'notably', 'importantly',
        'significantly', 'sadly', 'luckily', 'preferable', 'desirable',
        'useful', 'valuable']
    },
    selfmention: {
      zh: '自我提及', en: 'Self-mention',
      func: '作者显性出场（第一人称）',
      items: ['i', 'we', 'my', 'me', 'our', 'us', 'mine', 'ours',
        'the author', 'the present author']
    },
    engagement: {
      zh: '参与标记', en: 'Engagement markers',
      func: '直接称呼读者、建立关系',
      items: ['consider', 'note that', 'you can see', 'you may', 'let us',
        "let's", 'imagine', 'recall', 'you', 'your', 'should', 'must',
        'ought to', 'need to', 'it is important to note', 'as you can see',
        'one should', 'the reader']
    }
  };

  // 写作节奏页使用的模板化表达示例。
  var AI_PHRASES = {
    verb: ['delve into', 'delve', 'navigate the complexities', 'embark on',
      'foster a sense of', 'engender', 'underscore', 'encapsulate',
      'harness the power of', 'leverage', 'streamline', 'optimize',
      'facilitate', 'cater to', 'pivot', 'pivotal', 'commendable'],
    noun: ['tapestry', 'landscape of', 'realm of', 'ecosystem of',
      'paradigm shift', 'nuanced perspective', 'multifaceted approach',
      'intricate balance', 'holistic view', 'robust framework', 'robust frameworks',
      'transformative impact', 'paramount importance'],
    connective: ['in conclusion', 'it is important to note that',
      'it is worth noting', 'in this comprehensive guide', 'dive deeper',
      'deep dive', 'in essence', 'ultimately', 'in summary'],
    hedge: ['while it may', 'on the other hand', 'in light of', 'in the realm of',
      'when it comes to', 'it is crucial to', 'plays a crucial role',
      'plays a pivotal role', 'it is essential to']
  };

  var ALL_AI = AI_PHRASES.verb.concat(AI_PHRASES.noun,
    AI_PHRASES.connective, AI_PHRASES.hedge);

  function norm(s) { return s.toLowerCase().replace(/\s+/g, ' '); }

  function pattern(item) {
    var literal = item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?<![\\p{L}\\p{N}_])' + literal + '(?![\\p{L}\\p{N}_])', 'gu');
  }

  function hit(text, item) {
    return pattern(item).test(norm(text));
  }

  /** 统计一个类别命中的条目与出现次数 */
  function scanCategory(text, cat) {
    var hits = [];
    var t = norm(text);
    cat.items.forEach(function (item) {
      var matches = t.match(pattern(item));
      if (matches) hits.push({ item: item, count: matches.length });
    });
    return hits;
  }

  function scanGroup(text, group) {
    var out = {};
    var total = 0;
    Object.keys(group).forEach(function (k) {
      var hits = scanCategory(text, group[k]);
      var n = hits.reduce(function (a, h) { return a + h.count; }, 0);
      out[k] = { meta: group[k], hits: hits, count: n };
      total += n;
    });
    return { cats: out, total: total };
  }

  global.MLLex = {
    INTERACTIVE: INTERACTIVE,
    INTERACTIONAL: INTERACTIONAL,
    AI_PHRASES: AI_PHRASES,
    ALL_AI: ALL_AI,
    hit: hit,
    scanCategory: scanCategory,
    scanGroup: scanGroup
  };
})(typeof window !== 'undefined' ? window : globalThis);
