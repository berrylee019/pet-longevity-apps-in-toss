import { describe, expect, it } from 'vitest';
import { CREDIT_PRODUCTS, findProductBySku, formatWon } from '../src/config/products';
import { buildStreamlitUrl, STREAMLIT_ORIGIN } from '../src/config/app';

describe('인앱결제 상품(SKU) 정의', () => {
  it('콘솔에 등록된 3종 SKU를 그대로 갖고 있어요', () => {
    expect(CREDIT_PRODUCTS.map((product) => product.sku)).toEqual([
      'ait.0000069189.cbde98f2.d14d3675b2.8801944047',
      'ait.0000069189.a4fb5db6.9fb8aa47a0.8802025951',
      'ait.0000069189.bcbe6ad1.007ff5e484.8802100329',
    ]);
    expect(CREDIT_PRODUCTS.map((product) => product.amount)).toEqual([1100, 1980, 4950]);
    expect(CREDIT_PRODUCTS.map((product) => product.credits)).toEqual([5, 10, 30]);
  });

  it('SKU로 상품을 찾고, 모르는 SKU는 undefined예요', () => {
    expect(findProductBySku('ait.0000069189.a4fb5db6.9fb8aa47a0.8802025951')?.credits).toBe(10);
    expect(findProductBySku('ait.unknown')).toBeUndefined();
  });

  it('금액은 천 단위로 표시해요', () => {
    expect(formatWon(4950)).toBe('4,950원');
  });
});

describe('Streamlit iframe 주소', () => {
  it('device_id와 embed=true를 붙여요', () => {
    const url = new URL(buildStreamlitUrl('device-1234'));
    expect(url.origin).toBe(STREAMLIT_ORIGIN);
    expect(url.searchParams.get('device_id')).toBe('device-1234');
    expect(url.searchParams.get('embed')).toBe('true');
    expect(url.searchParams.get('refresh')).toBeNull();
  });

  it('새로 고칠 때마다 다른 refresh 값을 붙여요', () => {
    const url = new URL(buildStreamlitUrl('device-1234', 1700000000000));
    expect(url.searchParams.get('refresh')).toBe('1700000000000');
  });
});
