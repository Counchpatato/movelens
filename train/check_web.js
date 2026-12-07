/* 回归检查：从网页分析入口验证分句、词表查找和示例。 */
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../web/model.js');
require('../web/engine.js');
require('../web/examples.js');
require('../web/lexicons.js');

const engine = globalThis.MLEngine;
const model = globalThis.MOVELENS_MODEL;
const lexicons = globalThis.MLLex;
const split = (text) => engine.splitSentences(text).map((sentence) => sentence.text);

assert.deepEqual(split('The study focused on the U.S. It then investigated Canada.'), [
  'The study focused on the U.S.',
  'It then investigated Canada.'
]);
assert.deepEqual(split('J. Smith discussed the U.S. Department of Education.'), [
  'J. Smith discussed the U.S. Department of Education.'
]);
assert.deepEqual(split('The teacher said, “This needs work.” Students agreed.'), [
  'The teacher said, “This needs work.”',
  'Students agreed.'
]);
assert.deepEqual(split('Participants selected option A. The task then ended.'), [
  'Participants selected option A.',
  'The task then ended.'
]);
assert.deepEqual(split('The team (see Smith et al.) reported the result. The work continued.'), [
  'The team (see Smith et al.) reported the result.',
  'The work continued.'
]);
assert.deepEqual(split('It cited Smith et al. (2022). The effect was 1.5 points.[2–4] We replicated it.'), [
  'It cited Smith et al. (2022).',
  'The effect was 1.5 points.[2–4]',
  'We replicated it.'
]);

const modelOutput = engine.analyze('The appendix contains a constructor function.', model);
assert(modelOutput.sentences[0].probs.every(Number.isFinite));
assert.equal(engine.analyze('constructor', model).vocabCoverage, 0);
assert.deepEqual(lexicons.scanCategory('It may happen, maybe in May.', {items: ['may']}), [
  {item: 'may', count: 2}
]);
assert(!lexicons.hit('briefly noted', 'fly noted'));

const expected = {good: '1112233', nom2: '1111133', longm1: '111111123'};
for (const example of globalThis.MLExamples) {
  if (!Object.hasOwn(expected, example.key)) continue;
  const output = engine.analyze(example.text, model);
  assert.equal(output.sentences.map((sentence) => sentence.move).join(''), expected[example.key]);
}

console.log('分句、词表和语步示例回归检查通过');
