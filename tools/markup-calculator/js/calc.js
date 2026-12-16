/**
 * 値入率計算機の計算処理。
 * 仕入値と値入率を個別に検証し、目標値入率を下回らない販売価格を返す。
 */
(() => {
  'use strict';

  const MAX_INTEGER_DIGITS = 12;
  const MAX_DECIMAL_DIGITS = 2;

  function incomplete(message) {
    return { status: 'incomplete', message };
  }

  function invalid(message) {
    return { status: 'invalid', message };
  }

  function parseNumber(value, label) {
    const text = String(value ?? '').trim();
    if (!text) return incomplete(`${label}を入力してください`);
    if (!/^\d+(?:\.\d{0,2})?$/.test(text)) {
      return invalid(`${label}は小数点以下2桁までで入力してください`);
    }

    const [integerPart, fraction = ''] = text.split('.');
    if (integerPart.length > MAX_INTEGER_DIGITS) {
      return invalid(`${label}の整数部は${MAX_INTEGER_DIGITS}桁以内にしてください`);
    }

    const hundredths = BigInt(integerPart + fraction.padEnd(MAX_DECIMAL_DIGITS, '0'));
    return { status: 'valid', hundredths };
  }

  function calculate(costValue, rateValue) {
    const costResult = parseNumber(costValue, '仕入値');
    const rateResult = parseNumber(rateValue, '値入率');

    if (costResult.status === 'invalid') return costResult;
    if (rateResult.status === 'invalid') return rateResult;
    if (costResult.status !== 'valid' || rateResult.status !== 'valid') {
      if (costResult.status !== 'valid' && rateResult.status !== 'valid') {
        return incomplete('仕入値と値入率を入力してください');
      }
      return costResult.status !== 'valid' ? costResult : rateResult;
    }

    const cost = Number(costResult.hundredths) / 100;
    const ratePercent = Number(rateResult.hundredths) / 100;
    if (cost <= 0) return invalid('仕入値は0円より大きい数値にしてください');
    if (ratePercent < 0 || ratePercent >= 100) return invalid('値入率は0%以上100%未満にしてください');

    // 0.01円、0.01%単位の整数から商と余りを求め、割り切れる価格に1円足さない。
    const numerator = costResult.hundredths * 100n;
    const denominator = 10000n - rateResult.hundredths;
    const whole = numerator / denominator;
    const remainder = numerator % denominator;
    const rounded = remainder !== 0n;
    const sellingPrice = Number(rounded ? whole + 1n : whole);
    if (!Number.isSafeInteger(sellingPrice)) return invalid('計算結果が大きすぎます');

    return {
      status: 'valid',
      cost,
      rate: ratePercent / 100,
      ratePercent,
      rawPrice: Number(whole) + Number(remainder) / Number(denominator),
      rounded,
      sellingPrice,
      actualRate: (sellingPrice - cost) / sellingPrice
    };
  }

  globalThis.MarkupCalc = Object.freeze({
    MAX_INTEGER_DIGITS,
    MAX_DECIMAL_DIGITS,
    calculate
  });
})();
