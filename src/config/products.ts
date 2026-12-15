/**
 * 인앱결제 상품(크레딧 이용권) 정의
 *
 * SKU는 앱인토스 콘솔에 등록된 값과 정확히 같아야 해요. (`ait.0000069189.…`)
 * 금액은 화면 표시용이고, 실제 결제 금액은 토스 결제창이 콘솔 값으로 보여 줘요.
 */

export interface CreditProduct {
  /** 앱인토스 콘솔에 등록된 SKU */
  sku: string;
  /** 충전되는 상담 횟수 */
  credits: number;
  /** 화면에 보여 줄 이름 */
  title: string;
  /** 결제 금액(원) */
  amount: number;
  /** 1회당 가격 라벨 */
  perUseLabel: string;
  /** 추천 배지 (없으면 표시하지 않아요) */
  badge?: string;
}

export const CREDIT_PRODUCTS: CreditProduct[] = [
  {
    sku: 'ait.0000069189.cbde98f2.d14d3675b2.8801944047',
    credits: 5,
    title: '5회 이용권',
    amount: 1100,
    perUseLabel: '1회당 220원',
  },
  {
    sku: 'ait.0000069189.a4fb5db6.9fb8aa47a0.8802025951',
    credits: 10,
    title: '10회 이용권',
    amount: 1980,
    perUseLabel: '1회당 198원',
    badge: '인기',
  },
  {
    sku: 'ait.0000069189.bcbe6ad1.007ff5e484.8802100329',
    credits: 30,
    title: '30회 이용권',
    amount: 4950,
    perUseLabel: '1회당 165원',
    badge: '가장 저렴',
  },
];

/** SKU로 상품을 찾아요. 콘솔에 없는 SKU면 undefined를 돌려줘요. */
export function findProductBySku(sku: string): CreditProduct | undefined {
  return CREDIT_PRODUCTS.find((product) => product.sku === sku);
}

/** 금액을 `1,100원` 형태로 표시해요. */
export function formatWon(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`;
}
