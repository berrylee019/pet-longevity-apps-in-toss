import {
  AD_ERROR_LIMITED_PLACEMENT,
  AD_ERROR_NO_FILL,
  AD_LOAD_TIMEOUT_MS,
  AD_SHOW_TIMEOUT_MS,
  REWARD_RETRY_DELAY_MS,
} from '../config/ads';

/**
 * 리워드(보상형) 광고 상태 관리
 *
 * 앱인토스 광고 2.0은 전면형과 리워드형이 같은 API(`loadFullScreenAd` / `showFullScreenAd`)를 쓰고,
 * 광고 종류는 광고 그룹 ID로 정해져요. 리워드형에서만 `userEarnedReward` 이벤트가 한 번 더 오는데,
 * **보상은 이 이벤트를 받았을 때만 지급**해야 해요. (`dismissed`만으로 지급하면 안 돼요.)
 *
 * React와 분리해 두어서 테스트에서 가짜 Ads 객체로 그대로 검증할 수 있어요.
 */

export type FullScreenAdEvent =
  | { type: 'loaded' }
  | { type: 'requested' }
  | { type: 'show' }
  | { type: 'impression' }
  | { type: 'clicked' }
  | { type: 'dismissed' }
  | { type: 'failedToShow' }
  | { type: 'userEarnedReward'; data?: { unitType?: string; unitAmount?: number } };

export interface FullScreenAdParams {
  options: { adGroupId: string };
  onEvent: (event: FullScreenAdEvent) => void;
  onError: (error: unknown) => void;
}

/** `Ads.loadFullScreenAd` / `Ads.showFullScreenAd`와 같은 모양 (테스트에서 가짜로 바꿔 끼워요) */
export interface FullScreenAdApi {
  isSupported(): boolean;
  load(params: FullScreenAdParams): () => void;
  show(params: FullScreenAdParams): () => void;
}

export type RewardOutcome =
  /** 광고를 끝까지 보고 보상을 받았어요 (userEarnedReward) */
  | { status: 'rewarded'; unitType?: string; unitAmount?: number }
  /** 사용자가 중간에 닫았어요 (보상 없음) */
  | { status: 'dismissed' }
  /** 광고를 띄우지 못했어요 (재고 없음·표시 실패 등) */
  | { status: 'failed'; code?: number }
  /** 이 환경에서 리워드 광고를 쓸 수 없어요 (미지원·제한 지면·설정 없음) */
  | { status: 'unavailable' };

export interface RewardedAdControllerOptions {
  adGroupId: string;
  ads: FullScreenAdApi;
  /** 보상을 받은 순간 (지급 로직은 호출한 쪽이 해요) */
  onReward?: (reward: { unitType?: string; unitAmount?: number }) => void;
  /** 광고가 닫혔을 때 (보상 없음) */
  onDismissed?: () => void;
  /** 광고를 띄우지 못했을 때 */
  onError?: (code?: number) => void;
  /** 상태가 바뀌었을 때 (버튼 노출 여부를 다시 계산하라고 알려 줘요) */
  onStateChange?: () => void;
  loadTimeoutMs?: number;
  showTimeoutMs?: number;
  retryDelayMs?: number;
  now?: () => number;
  setTimeout?: (handler: () => void, ms: number) => number;
  clearTimeout?: (id: number) => void;
}

export interface RewardedAdController {
  /** 지금 광고를 띄울 수 있는 상태인지 (설정·지원·차단·재시도 대기 반영) */
  isAvailable(): boolean;
  /** 광고를 미리 불러와 둬요. (실패해도 조용히 넘어가요) */
  preload(): void;
  /** 광고를 띄우고 결과를 돌려줘요. 절대 예외를 던지지 않아요. */
  show(): Promise<RewardOutcome>;
  /** 화면을 떠날 때 리스너·타이머 정리 */
  dispose(): void;
}

/** SDK가 던진 에러에서 앱인토스 광고 에러 코드만 뽑아요. */
export function readAdErrorCode(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'number') return code;
  }
  return undefined;
}

export function createRewardedAdController(options: RewardedAdControllerOptions): RewardedAdController {
  const { adGroupId, ads, onReward, onDismissed, onError, onStateChange } = options;
  const loadTimeoutMs = options.loadTimeoutMs ?? AD_LOAD_TIMEOUT_MS;
  const showTimeoutMs = options.showTimeoutMs ?? AD_SHOW_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? REWARD_RETRY_DELAY_MS;
  const now = options.now ?? (() => Date.now());
  const schedule = options.setTimeout ?? ((handler, ms) => globalThis.setTimeout(handler, ms) as unknown as number);
  const unschedule = options.clearTimeout ?? ((id) => globalThis.clearTimeout(id));

  let supported: boolean | null = null;
  /** 1005(제한 지면)를 받으면 이 세션에서는 다시 시도하지 않아요. */
  let blocked = false;
  let loaded = false;
  let loading = false;
  let retryAt = 0;
  let disposed = false;

  let unsubscribeLoad: (() => void) | null = null;
  let unsubscribeShow: (() => void) | null = null;
  let loadTimer: number | null = null;
  let showTimer: number | null = null;

  let pendingLoad: ((ready: boolean) => void) | null = null;
  let pendingShow: ((outcome: RewardOutcome) => void) | null = null;
  let showing = false;

  const notify = () => {
    try {
      onStateChange?.();
    } catch {
      // 상태 갱신 콜백 오류는 무시
    }
  };

  const supportedNow = (): boolean => {
    if (supported === null) {
      try {
        supported = ads.isSupported();
      } catch {
        supported = false;
      }
    }
    return supported;
  };

  const clearLoadTimer = () => {
    if (loadTimer !== null) {
      unschedule(loadTimer);
      loadTimer = null;
    }
  };

  const clearShowTimer = () => {
    if (showTimer !== null) {
      unschedule(showTimer);
      showTimer = null;
    }
  };

  const callUnsubscribe = (unsubscribe: (() => void) | null) => {
    if (!unsubscribe) return;
    try {
      unsubscribe();
    } catch {
      // 해제 중 오류는 무시
    }
  };

  const resetLoad = () => {
    callUnsubscribe(unsubscribeLoad);
    unsubscribeLoad = null;
    clearLoadTimer();
    loaded = false;
    loading = false;
  };

  const resetShow = () => {
    callUnsubscribe(unsubscribeShow);
    unsubscribeShow = null;
    clearShowTimer();
    showing = false;
  };

  const release = () => {
    resetLoad();
    resetShow();
  };

  const settleLoad = (ready: boolean) => {
    const resolve = pendingLoad;
    pendingLoad = null;
    if (resolve) resolve(ready);
  };

  const settleShow = (outcome: RewardOutcome) => {
    const resolve = pendingShow;
    pendingShow = null;
    if (resolve) resolve(outcome);
  };

  const handleError = (error: unknown) => {
    const code = readAdErrorCode(error);
    if (code === AD_ERROR_LIMITED_PLACEMENT) {
      // 광고 운영 정책상 송출이 제한된 지면: 이 세션에서는 버튼을 숨겨요.
      blocked = true;
    } else if (code === AD_ERROR_NO_FILL) {
      // 일시적 재고 부족: 잠시 뒤에만 다시 시도해요.
      retryAt = now() + retryDelayMs;
    }
    console.warn('[ads] 리워드 광고를 불러오지 못했어요.', code ?? error);
    notify();
  };

  const failShow = (code?: number) => {
    resetShow();
    loaded = false;
    if (code === AD_ERROR_LIMITED_PLACEMENT) blocked = true;
    else if (code === AD_ERROR_NO_FILL) retryAt = now() + retryDelayMs;
    notify();
    onError?.(code);
    settleShow(code !== undefined && code !== AD_ERROR_NO_FILL ? { status: 'failed', code } : { status: 'failed' });
  };

  const loadOnce = (): Promise<boolean> => {
    if (disposed) return Promise.resolve(false);
    if (!adGroupId || !supportedNow() || blocked || now() < retryAt) return Promise.resolve(false);
    if (loaded) return Promise.resolve(true);
    if (pendingLoad) return new Promise<boolean>((resolve) => {
      // 이미 불러오는 중: 끝나면 같은 결과를 같이 받아요.
      const previous = pendingLoad!;
      pendingLoad = (ready) => {
        previous(ready);
        resolve(ready);
      };
    });

    loading = true;

    return new Promise<boolean>((resolve) => {
      pendingLoad = resolve;
      callUnsubscribe(unsubscribeLoad);
      loadTimer = schedule(() => {
        loadTimer = null;
        loading = false;
        resetLoad();
        notify();
        settleLoad(false);
      }, loadTimeoutMs);

      try {
        unsubscribeLoad = ads.load({
          options: { adGroupId },
          onEvent: (event) => {
            if (event.type !== 'loaded' || disposed) return;
            clearLoadTimer();
            loading = false;
            loaded = true;
            notify();
            settleLoad(true);
          },
          onError: (error) => {
            clearLoadTimer();
            loading = false;
            loaded = false;
            handleError(error);
            settleLoad(false);
          },
        });
      } catch (error) {
        clearLoadTimer();
        loading = false;
        handleError(error);
        settleLoad(false);
      }
    });
  };

  const showLoaded = (): Promise<RewardOutcome> => {
    if (pendingShow) return new Promise<RewardOutcome>((resolve) => {
      const previous = pendingShow!;
      pendingShow = (outcome) => {
        previous(outcome);
        resolve(outcome);
      };
    });

    showing = true;

    return new Promise<RewardOutcome>((resolve) => {
      pendingShow = resolve;
      callUnsubscribe(unsubscribeShow);

      showTimer = schedule(() => {
        showTimer = null;
        // 끝 이벤트가 오지 않아도 화면이 잠기지 않게 정리해요. (보상은 지급하지 않아요)
        failShow();
      }, showTimeoutMs);

      let rewarded = false;

      try {
        unsubscribeShow = ads.show({
          options: { adGroupId },
          onEvent: (event) => {
            if (disposed) return;
            if (event.type === 'userEarnedReward') {
              // 보상 지급은 이 이벤트에서만!
              rewarded = true;
              clearShowTimer();
              resetShow();
              loaded = false;
              const reward = {
                unitType: event.data?.unitType,
                unitAmount: event.data?.unitAmount,
              };
              onReward?.(reward);
              notify();
              settleShow({ status: 'rewarded', ...reward });
              // 다음 광고를 미리 불러와 둬요. (load → show → load)
              void loadOnce();
              return;
            }
            if (event.type === 'dismissed') {
              clearShowTimer();
              resetShow();
              loaded = false;
              notify();
              if (!rewarded) onDismissed?.();
              settleShow(rewarded ? { status: 'rewarded' } : { status: 'dismissed' });
              void loadOnce();
              return;
            }
            if (event.type === 'failedToShow') {
              clearShowTimer();
              failShow();
            }
          },
          onError: (error) => {
            clearShowTimer();
            failShow(readAdErrorCode(error));
          },
        });
      } catch (error) {
        clearShowTimer();
        failShow(readAdErrorCode(error));
      }
    });
  };

  return {
    isAvailable(): boolean {
      if (disposed || blocked) return false;
      if (!adGroupId || !supportedNow()) return false;
      return now() >= retryAt;
    },

    preload(): void {
      if (disposed || loading || loaded || showing) return;
      void loadOnce();
    },

    async show(): Promise<RewardOutcome> {
      if (disposed) return { status: 'unavailable' };
      if (!adGroupId || !supportedNow()) return { status: 'unavailable' };
      if (blocked || now() < retryAt) return { status: 'unavailable' };
      if (showing && pendingShow) {
        // 이미 떠 있는 광고: 그 결과를 같이 기다려요.
        return new Promise<RewardOutcome>((resolve) => {
          const previous = pendingShow!;
          pendingShow = (outcome) => {
            previous(outcome);
            resolve(outcome);
          };
        });
      }

      const ready = loaded || (await loadOnce());
      if (!ready) bindRetry();
      if (!ready) return { status: 'failed' };
      return showLoaded();
    },

    dispose(): void {
      disposed = true;
      release();
      settleLoad(false);
      settleShow({ status: 'unavailable' });
    },
  };

  /** 로드가 실패했을 때, 잠시 뒤 다시 시도할 수 있게 쿨다운을 걸어요. */
  function bindRetry() {
    if (retryAt > now()) return;
    retryAt = now() + retryDelayMs;
    notify();
  }
}
