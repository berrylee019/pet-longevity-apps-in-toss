// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { interpretRewardResponse, isRewardEndpointAvailable, resetRewardSupportCache } from '../src/rewards/rewardClient';

describe('광고 보상 지급 응답 해석 (POST /reward)', () => {
  it('granted: true면 지급 성공이에요', () => {
    const outcome = interpretRewardResponse(200, { granted: true, balance: 4 });
    expect(outcome.status).toBe('granted');
    expect(outcome.balance).toBe(4);
  });

  it('성공 status만 와도 지급 성공으로 봐요', () => {
    expect(interpretRewardResponse(200, { status: 'GRANTED' }).status).toBe('granted');
    expect(interpretRewardResponse(200, { status: 'already_granted' }).status).toBe('granted');
  });

  it('엔드포인트가 없는 서버(404·405·501)는 지급 불가로 봐요', () => {
    expect(interpretRewardResponse(404, { detail: 'Not Found' })).toMatchObject({ status: 'unsupported' });
    expect(interpretRewardResponse(405, null).status).toBe('unsupported');
    expect(interpretRewardResponse(501, null).status).toBe('unsupported');
  });

  it('서버 오류(5xx)·네트워크 오류는 확인 중(pending)으로 남겨 재시도해요', () => {
    expect(interpretRewardResponse(500, null).status).toBe('pending');
    expect(interpretRewardResponse(503, null).status).toBe('pending');
    expect(interpretRewardResponse(200, { status: 'PENDING' }).status).toBe('pending');
  });

  it('요청 형식 오류(400·422)는 다시 보내도 같으니 포기해요', () => {
    expect(interpretRewardResponse(422, { detail: [] }).status).toBe('unsupported');
  });

  it('본문이 비어 있어도 예외 없이 해석해요', () => {
    expect(interpretRewardResponse(200, undefined).status).toBe('pending');
    expect(interpretRewardResponse(200, 'not-json').status).toBe('pending');
  });
});

describe('크레딧 서버의 /reward 지원 확인', () => {
  afterEach(() => {
    resetRewardSupportCache();
    vi.unstubAllGlobals();
  });

  function stubOpenApi(paths: Record<string, unknown> | null, status = 200) {
    const fetchMock = vi.fn(async () => ({
      ok: status === 200,
      status,
      json: async () => ({ openapi: '3.1.0', paths }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('/reward가 있으면 true예요', async () => {
    stubOpenApi({ '/credits/{device_id}': {}, '/reward': {} });
    await expect(isRewardEndpointAvailable()).resolves.toBe(true);
  });

  it('없으면 false예요 (보상 카드를 숨겨요)', async () => {
    stubOpenApi({ '/credits/{device_id}': {}, '/consume': {}, '/verify-order': {} });
    await expect(isRewardEndpointAvailable()).resolves.toBe(false);
  });

  it('문서를 못 받으면 false로 두고, 다음에 다시 확인해요', async () => {
    stubOpenApi(null, 503);
    await expect(isRewardEndpointAvailable()).resolves.toBe(false);

    stubOpenApi({ '/reward': {} });
    await expect(isRewardEndpointAvailable()).resolves.toBe(true);
  });
});
