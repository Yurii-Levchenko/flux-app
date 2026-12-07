// Тарифи PSA для превʼю онбордингу — та сама таблиця, що й у бекенді (api/app/domain/grading.py).
// Картка на екрані картки рахується на сервері (POST /grade-advice), тут — лише статичне превʼю.

/** [ціна за картку, макс. заявлена вартість] — PSA, листопад 2026. Заявлена вартість = ціна після грейду (PSA 10). */
const PSA_TIERS: [fee: number, maxValue: number][] = [
  [39.99, 500],
  [59.99, 1_000],
  [79.99, 1_500],
  [199, 2_500],
  [349, 5_000],
  [599, 10_000],
];

/** Доставка до PSA і назад зі страховкою [гіпотеза], USD. */
export const SHIPPING_ESTIMATE = 30;

export function psaFee(declaredValue: number): number {
  return (PSA_TIERS.find(([, max]) => declaredValue <= max) ?? PSA_TIERS[PSA_TIERS.length - 1])[0];
}

/** Очікуваний прибуток від грейдингу для типової акуратної картки (шанси PSA 10 = 30 %, PSA 9 = 50 %, решта — як raw). */
export function expectedProfit(raw: number, psa9: number, psa10: number): number {
  return 0.3 * psa10 + 0.5 * psa9 + 0.2 * raw - psaFee(psa10) - SHIPPING_ESTIMATE - raw;
}
