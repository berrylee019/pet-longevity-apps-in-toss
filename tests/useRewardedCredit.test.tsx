// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

/**
 * 광고 보상 흐름 통합 테스트 (AI 수의사)
 *
 * 가짜 SDK로 "광고를 끝까지 봄"을 만들고, 크레딧 서버 `POST /reward` 응답에 따라
 * - 지급 확인 → 화면 새로 고침(onGranted)
 * - 광고만 닫음 → 지급 없음
 * 이 되는지 확인해요.
 */

type ShowEvent = { type: string; data?: { unitType?: string; unitAmount?: number } };
let showEvents: ShowEvent[] = [];
let showError: unknown = null;
/** 광고 미리 불러오기(load)에서 SDK가 돌려줄 에러 (1005 등) */
let loadError: unknown = null;

vi.mock('@apps-in-toss/web-framework', () => {
  const supported = () => true;
  return {
    Ads: {
      loadFullScreenAd: Object.assign(
        (params: { onEvent: (event: { type: string }) => void; onError: (error: unknown) => void }) => {
          setTimeout(() => {
            if (loadError) {
              params.onError(loadError);
              return;
            }
            params.onEvent({ type: 'loaded' });
          }, 0);
          return () => {};
        },
        { isSupported: supported },
      ),
      showFullScreenAd: Object.assign(
        (params: { onEvent: (event: ShowEvent) => void; onError: (error: unknown) => void }) => {
          setTimeout(() => {
            if (showError) {
              params.onError(showError);
              return;
            }
            showEvents.forEach((event) => params.onEvent(event));
          }, 0);
          return () => {};
        },
        { isSupported: supported },
      ),
    },
  };
});

let container: HTMLDivElement;
let root: Root;

interface HarnessResult {
  available: boolean;
  visible: boolean;
  remaining: number;
  notice: string | null;
  claim: () => void;
}

let latest: HarnessResult | null = null;

async function renderHarness(onGranted: (balance?: number) => void) {
  // 테스트 광고 ID를 직접 넘겨서 QR 테스트 빌드와 같은 상태를 만들어요.
  const { useRewardedCredit } = await import('../src/rewards/useRewardedCredit');
  const { getOrCreateDeviceId } = await import('../src/utils/deviceId');

  function Harness() {
    const deviceId = getOrCreateDeviceId();
    const reward = useRewardedCredit({ deviceId, onGranted, adGroupId: 'ait-ad-test-rewarded-id' });
    latest = reward;
    return <button onClick={reward.claim}>광고 보고 1회 받기</button>;
  }

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  flushSync(() => root.render(<Harness />));
  // 광고 미리 로드(loaded)가 끝날 때까지 기다려요.
  await new Promise((resolve) => setTimeout(resolve, 10));
}

function clickClaim() {
  flushSync(() => {
    container.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  showEvents = [];
  showError = null;
  loadError = null;
  latest = null;
});

/** 훅의 비동기 흐름(광고 이벤트 → 서버 응답)과 React 갱신이 끝날 때까지 기다려요. */
async function settle() {
  for (let i = 0; i < 12; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  flushSync(() => {});
}

afterEach(() => {
  if (root) flushSync(() => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('광고 보상 → 크레딧 지급', () => {
  it('광고를 끝까지 보고 서버가 지급을 확인하면 화면을 새로 고쳐요', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ granted: true, balance: 1 }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const onGranted = vi.fn();

    await renderHarness(onGranted);
    expect(latest?.visible).toBe(true);
    expect(latest?.available).toBe(true);

    showEvents = [{ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }, { type: 'dismissed' }];
    clickClaim();
    await settle();

    expect(onGranted).toHaveBeenCalledTimes(1);
    expect(onGranted).toHaveBeenCalledWith(1);

    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.deviceId).toBeTruthy();
    expect(body.rewardId.startsWith('reward-')).toBe(true);
    expect(body.unitAmount).toBe(1);
  });

  it('광고를 중간에 닫으면 서버에 청구하지 않아요', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const onGranted = vi.fn();

    await renderHarness(onGranted);
    showEvents = [{ type: 'dismissed' }];
    clickClaim();
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onGranted).not.toHaveBeenCalled();
    expect(latest?.notice).toContain('끝까지 봐야');
  });

  it('서버에 /reward가 없으면(404) 보상을 지급하지 않고 안내해요', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'Not Found' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const onGranted = vi.fn();

    await renderHarness(onGranted);
    showEvents = [{ type: 'userEarnedReward' }];
    clickClaim();
    await settle();

    expect(onGranted).not.toHaveBeenCalled();
    expect(latest?.notice).toContain('광고 보상을 받을 수 없어요');
  });

  it('지급 확인이 늦으면(5xx) 보상을 남겨 두고 확인 중이라고 안내해요', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => null,
    }));
    vi.stubGlobal('fetch', fetchMock);
    const onGranted = vi.fn();

    await renderHarness(onGranted);
    showEvents = [{ type: 'userEarnedReward' }];
    clickClaim();
    await settle();

    expect(onGranted).not.toHaveBeenCalled();
    expect(latest?.notice).toContain('확인');
  });
});

describe('광고를 띄울 수 없을 때 (1005 광고 제한)', () => {
  it('광고를 미리 불러오다 1005를 받으면 보상 카드를 숨겨요', async () => {
    loadError = { code: 1005 };
    await renderHarness(vi.fn());
    await settle();

    // 누를 수 없는 회색 버튼을 남기지 않고, 카드 자체를 숨겨요. (앱인토스 1005 안내)
    expect(latest?.available).toBe(false);
    expect(latest?.visible).toBe(false);
  });

  it('광고를 띄우는 순간 1005를 받으면 보상 카드를 숨기고 보상을 지급하지 않아요', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const onGranted = vi.fn();

    await renderHarness(onGranted);
    expect(latest?.visible).toBe(true);

    showEvents = [];
    showError = { code: 1005 };
    clickClaim();
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onGranted).not.toHaveBeenCalled();
    expect(latest?.available).toBe(false);
    expect(latest?.visible).toBe(false);
  });
});
