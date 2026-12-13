import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ads } from '@apps-in-toss/web-framework';
import {
  createRewardedAdController,
  type FullScreenAdApi,
  type RewardOutcome,
  type RewardedAdController,
} from './rewardedAdController';

interface UseRewardedAdOptions {
  /** 리워드(보상형) 광고 그룹 ID (없으면 버튼을 노출하지 않아요) */
  adGroupId: string;
  /** 보상을 받은 순간 */
  onReward?: (reward: { unitType?: string; unitAmount?: number }) => void;
}

export interface UseRewardedAdResult {
  /** 지금 광고를 띄울 수 있는 상태인지 */
  available: boolean;
  /** 광고를 띄우고 결과를 받아요. (예외를 던지지 않아요) */
  show: () => Promise<RewardOutcome>;
}

/** 앱인토스 SDK의 Ads 도메인을 컨트롤러가 쓰는 모양으로 맞춰요. */
const adsApi: FullScreenAdApi = {
  isSupported: () =>
    Ads.loadFullScreenAd.isSupported() === true && Ads.showFullScreenAd.isSupported() === true,
  load: ({ options, onEvent, onError }) =>
    Ads.loadFullScreenAd({
      options,
      onEvent: (event) => onEvent(event),
      onError,
    }),
  show: ({ options, onEvent, onError }) =>
    Ads.showFullScreenAd({
      options,
      onEvent: (event) => onEvent(event),
      onError,
    }),
};

/**
 * 리워드 광고 훅
 *
 * - 화면에 들어오면 광고를 미리 불러오고(`load`), 사용자가 누르면 띄워요(`show`).
 * - `userEarnedReward`를 받았을 때만 보상 콜백이 불려요(`dismissed`만으로는 지급 금지).
 * - 미지원 환경·제한 지면(1005)·재고 없음(1003)은 조용히 처리하고 앱 기능은 그대로 동작해요.
 */
export function useRewardedAd({ adGroupId, onReward }: UseRewardedAdOptions): UseRewardedAdResult {
  const [, forceRender] = useState(0);
  const onRewardRef = useRef(onReward);

  useEffect(() => {
    onRewardRef.current = onReward;
  }, [onReward]);

  const controller: RewardedAdController = useMemo(
    () =>
      createRewardedAdController({
        adGroupId,
        ads: adsApi,
        onReward: (reward) => onRewardRef.current?.(reward),
        onStateChange: () => forceRender((version) => version + 1),
      }),
    [adGroupId],
  );

  useEffect(() => {
    controller.preload();
    return () => controller.dispose();
  }, [controller]);

  const show = useCallback(() => controller.show(), [controller]);

  return { available: controller.isAvailable(), show };
}
