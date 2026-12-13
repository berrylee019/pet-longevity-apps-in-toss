import { describe, expect, it, vi } from 'vitest';
import {
  createRewardedAdController,
  readAdErrorCode,
  type FullScreenAdEvent,
  type FullScreenAdParams,
} from '../src/ads/rewardedAdController';

/**
 * 리워드 광고 상태 관리 테스트
 *
 * 앱인토스 규칙 중 가장 중요한 것: **`userEarnedReward`를 받았을 때만 보상을 지급한다.**
 * (`dismissed`만으로 지급 금지) 그 외에 1003(재고 없음)·1005(제한 지면)·미지원 환경에서
 * 앱 흐름이 막히지 않는지도 함께 확인해요.
 */
function createFakeAds(supported = true) {
  const state: {
    loadParams: FullScreenAdParams | null;
    showParams: FullScreenAdParams | null;
    loadUnsubscribed: boolean;
    showUnsubscribed: boolean;
  } = { loadParams: null, showParams: null, loadUnsubscribed: false, showUnsubscribed: false };

  const api = {
    isSupported: () => supported,
    load: (params: FullScreenAdParams) => {
      state.loadParams = params;
      return () => {
        state.loadUnsubscribed = true;
      };
    },
    show: (params: FullScreenAdParams) => {
      state.showParams = params;
      return () => {
        state.showUnsubscribed = true;
      };
    },
  };

  return {
    api,
    state,
    emitLoad: (event: FullScreenAdEvent) => state.loadParams?.onEvent(event),
    emitShow: (event: FullScreenAdEvent) => state.showParams?.onEvent(event),
    failLoad: (error: unknown) => state.loadParams?.onError(error),
    failShow: (error: unknown) => state.showParams?.onError(error),
  };
}

function createScheduler() {
  let nextId = 0;
  const tasks = new Map<number, () => void>();
  return {
    setTimeout: (handler: () => void) => {
      nextId += 1;
      tasks.set(nextId, handler);
      return nextId;
    },
    clearTimeout: (id: number) => {
      tasks.delete(id);
    },
    runAll: () => {
      const pending = Array.from(tasks.values());
      tasks.clear();
      pending.forEach((handler) => handler());
    },
  };
}

describe('리워드 광고 컨트롤러', () => {
  it('userEarnedReward를 받았을 때만 보상을 지급해요', async () => {
    const ads = createFakeAds();
    const onReward = vi.fn();
    const controller = createRewardedAdController({ adGroupId: 'ait-ad-test-rewarded-id', ads: ads.api, onReward });

    controller.preload();
    ads.emitLoad({ type: 'loaded' });
    expect(controller.isAvailable()).toBe(true);

    const pending = controller.show();
    ads.emitShow({ type: 'show' });
    ads.emitShow({ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } });

    await expect(pending).resolves.toEqual({ status: 'rewarded', unitType: 'coin', unitAmount: 1 });
    expect(onReward).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('광고를 중간에 닫으면(dismissed) 보상을 지급하지 않아요', async () => {
    const ads = createFakeAds();
    const onReward = vi.fn();
    const onDismissed = vi.fn();
    const controller = createRewardedAdController({
      adGroupId: 'ait-ad-test-rewarded-id',
      ads: ads.api,
      onReward,
      onDismissed,
    });

    controller.preload();
    ads.emitLoad({ type: 'loaded' });

    const pending = controller.show();
    ads.emitShow({ type: 'show' });
    ads.emitShow({ type: 'dismissed' });

    await expect(pending).resolves.toEqual({ status: 'dismissed' });
    expect(onReward).not.toHaveBeenCalled();
    expect(onDismissed).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('보상을 받은 뒤 닫힘 이벤트가 와도 지급 결과는 rewarded로 유지해요', async () => {
    const ads = createFakeAds();
    const controller = createRewardedAdController({ adGroupId: 'ait-ad-test-rewarded-id', ads: ads.api });

    controller.preload();
    ads.emitLoad({ type: 'loaded' });

    const pending = controller.show();
    ads.emitShow({ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } });
    ads.emitShow({ type: 'dismissed' });

    await expect(pending).resolves.toMatchObject({ status: 'rewarded' });
    controller.dispose();
  });

  it('1005(광고가 제한된 지면)를 받으면 그 세션에서는 더 시도하지 않아요', async () => {
    const ads = createFakeAds();
    const controller = createRewardedAdController({ adGroupId: 'ait-ad-test-rewarded-id', ads: ads.api });

    controller.preload();
    ads.failLoad({ code: 1005 });

    expect(controller.isAvailable()).toBe(false);
    await expect(controller.show()).resolves.toEqual({ status: 'unavailable' });
    controller.dispose();
  });

  it('1003(재고 없음)은 잠시 뒤 다시 시도할 수 있어요', async () => {
    const ads = createFakeAds();
    const scheduler = createScheduler();
    let clock = 1_000;
    const controller = createRewardedAdController({
      adGroupId: 'ait-ad-test-rewarded-id',
      ads: ads.api,
      retryDelayMs: 20_000,
      now: () => clock,
      setTimeout: scheduler.setTimeout,
      clearTimeout: scheduler.clearTimeout,
    });

    controller.preload();
    ads.failLoad({ code: 1003 });
    expect(controller.isAvailable()).toBe(false);

    clock += 20_001;
    expect(controller.isAvailable()).toBe(true);
    controller.dispose();
  });

  it('광고를 쓸 수 없는 환경(일반 브라우저)에서는 조용히 unavailable이에요', async () => {
    const ads = createFakeAds(false);
    const controller = createRewardedAdController({ adGroupId: 'ait-ad-test-rewarded-id', ads: ads.api });

    controller.preload();
    expect(ads.state.loadParams).toBeNull();
    expect(controller.isAvailable()).toBe(false);
    await expect(controller.show()).resolves.toEqual({ status: 'unavailable' });
    controller.dispose();
  });

  it('광고 그룹 ID가 비어 있으면 아무 것도 하지 않아요', async () => {
    const ads = createFakeAds();
    const controller = createRewardedAdController({ adGroupId: '', ads: ads.api });

    controller.preload();
    expect(ads.state.loadParams).toBeNull();
    await expect(controller.show()).resolves.toEqual({ status: 'unavailable' });
    controller.dispose();
  });

  it('로드 응답이 오지 않으면 시간 초과로 정리하고 앱 흐름을 막지 않아요', async () => {
    const ads = createFakeAds();
    const scheduler = createScheduler();
    const controller = createRewardedAdController({
      adGroupId: 'ait-ad-test-rewarded-id',
      ads: ads.api,
      setTimeout: scheduler.setTimeout,
      clearTimeout: scheduler.clearTimeout,
    });

    const pending = controller.show();
    scheduler.runAll();

    await expect(pending).resolves.toEqual({ status: 'failed' });
    expect(ads.state.loadUnsubscribed).toBe(true);
    controller.dispose();
  });

  it('failedToShow는 실패로 끝나고 다시 불러올 수 있어요', async () => {
    const ads = createFakeAds();
    const onError = vi.fn();
    const controller = createRewardedAdController({
      adGroupId: 'ait-ad-test-rewarded-id',
      ads: ads.api,
      onError,
    });

    controller.preload();
    ads.emitLoad({ type: 'loaded' });

    const pending = controller.show();
    ads.emitShow({ type: 'failedToShow' });

    await expect(pending).resolves.toEqual({ status: 'failed' });
    expect(onError).toHaveBeenCalled();
    controller.dispose();
  });

  it('에러 코드는 숫자 code만 읽어요', () => {
    expect(readAdErrorCode({ code: 1003 })).toBe(1003);
    expect(readAdErrorCode(new Error('boom'))).toBeUndefined();
    expect(readAdErrorCode(null)).toBeUndefined();
  });
});
