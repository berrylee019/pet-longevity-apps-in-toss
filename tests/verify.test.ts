import { describe, expect, it } from 'vitest';
import { interpretVerifyResponse } from '../src/utils/verifyClient';

describe('결제 검증 응답 해석 (/verify-order)', () => {
  it('granted: true면 지급 성공이에요', () => {
    const outcome = interpretVerifyResponse(200, { granted: true, status: 'GRANTED', balance: 10 });
    expect(outcome.granted).toBe(true);
    expect(outcome.retryable).toBe(false);
    expect(outcome.balance).toBe(10);
  });

  it('없는 주문 응답(NOT_FOUND)은 다시 시도할 수 있는 상태예요', () => {
    const outcome = interpretVerifyResponse(200, { granted: false, status: 'NOT_FOUND' });
    expect(outcome.granted).toBe(false);
    expect(outcome.retryable).toBe(true);
    expect(outcome.status).toBe('NOT_FOUND');
  });

  it('성공 status만 와도 지급 성공으로 봐요', () => {
    expect(interpretVerifyResponse(200, { status: 'completed' }).granted).toBe(true);
    expect(interpretVerifyResponse(200, { status: 'ALREADY_GRANTED' }).granted).toBe(true);
  });

  it('서버 오류(5xx)는 재시도 대상이에요', () => {
    const outcome = interpretVerifyResponse(503, null);
    expect(outcome.granted).toBe(false);
    expect(outcome.retryable).toBe(true);
  });

  it('잘못된 요청(4xx, 알 수 없는 상태)은 재시도하지 않아요', () => {
    const outcome = interpretVerifyResponse(400, { granted: false, status: 'INVALID_SKU' });
    expect(outcome.granted).toBe(false);
    expect(outcome.retryable).toBe(false);
  });

  it('본문이 비어 있어도 예외 없이 해석해요', () => {
    expect(interpretVerifyResponse(200, undefined).granted).toBe(false);
    expect(interpretVerifyResponse(200, 'not-json').granted).toBe(false);
  });
});
