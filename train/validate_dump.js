/* 校验脚本：把 JS 引擎在 CaRS-50 上的逐句预测导出，供 Python 对照
 * 用法: node validate_dump.js <corpus.json> <model.js> <engine.js> <out.json>
 */
const fs = require('fs');
const path = require('path');

const [, , corpusPath, modelPath, enginePath, outPath] = process.argv;

globalThis.window = globalThis;
require(path.resolve(enginePath));
eval(fs.readFileSync(modelPath, 'utf8'));
const MODEL = globalThis.MOVELENS_MODEL;
const E = globalThis.MLEngine;

const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
const classes = MODEL.classes;

const out = [];
for (const d of corpus.docs) {
  d.sentences.forEach((s) => {
    // 传入与 Python 相同的四位小数位置特征。
    const pos = s.pos;
    const a = E.predictOne(s.text, pos, MODEL.models.full, MODEL.markers, classes);
    const b = E.predictOne(s.text, pos, MODEL.models.structural, MODEL.markers, classes);
    out.push({
      doc: d.doc, id: s.id, step: s.step, move: s.move, pos: pos,
      full_move: a.move, full_conf: a.conf,
      stru_move: b.move, stru_conf: b.conf,
      feats: a.feats
    });
  });
}
fs.writeFileSync(outPath, JSON.stringify(out));
console.log('dumped', out.length, 'sentences ->', outPath);
