import assert from 'node:assert/strict';

await import('../tools/markup-calculator/js/calc.js');

const { MarkupCalc } = globalThis;
assert.ok(MarkupCalc, 'MarkupCalcが公開されていること');

const standard = MarkupCalc.calculate('500', '3');
assert.equal(standard.status, 'valid');
assert.equal(standard.cost, 500);
assert.equal(standard.ratePercent, 3);
assert.equal(standard.rate, 0.03);
assert.equal(standard.sellingPrice, 516);
assert.ok(Math.abs(standard.rawPrice - 515.4639175258) < 1e-8);

const decimals = MarkupCalc.calculate('500.25', '3.25');
assert.equal(decimals.cost, 500.25);
assert.equal(decimals.ratePercent, 3.25);
assert.equal(decimals.sellingPrice, 518);

for (const [cost, rate, expected] of [
  ['700', '30', 1000],
  ['350.00', '30.0', 500],
  ['0.01', '99.99', 100],
  ['67.75', '32.25', 100]
]) {
  const result = MarkupCalc.calculate(cost, rate);
  assert.equal(result.sellingPrice, expected, `${cost}円、${rate}%の端数なしの販売価格`);
  assert.equal(result.rawPrice, expected);
  assert.equal(result.rounded, false);
}
assert.equal(MarkupCalc.calculate('700.01', '30').sellingPrice, 1001);
assert.equal(MarkupCalc.calculate('699.99', '30').sellingPrice, 1000);
assert.equal(MarkupCalc.calculate('700.01', '30').rounded, true);
assert.equal(MarkupCalc.calculate('999999999999.99', '99.98').sellingPrice, 4999999999999950);
assert.equal(MarkupCalc.calculate('999999999999.99', '99.99').status, 'invalid');

assert.equal(MarkupCalc.calculate('1000', '25').sellingPrice, 1334);
assert.equal(MarkupCalc.calculate('1000.', '25.').sellingPrice, 1334, '小数部未入力は0扱い');
assert.equal(MarkupCalc.calculate('500', '0').sellingPrice, 500);
assert.equal(MarkupCalc.calculate('', '').status, 'incomplete');
assert.equal(MarkupCalc.calculate('500', '').status, 'incomplete');
assert.equal(MarkupCalc.calculate('0', '3').status, 'invalid');
assert.equal(MarkupCalc.calculate('500.123', '3').status, 'invalid');
assert.equal(MarkupCalc.calculate('500', '3.256').status, 'invalid');
assert.equal(MarkupCalc.calculate('500', '100').status, 'invalid');

console.log('値入率計算の2入力・小数2桁・切り上げ検査に成功');
