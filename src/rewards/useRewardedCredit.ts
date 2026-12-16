import { useCallback, useEffect, useRef, useState } from 'react';
import { AD_GROUP_IDS, isTestAdGroupId, REWARD_DAILY_LIMIT } from '../config/ads';
import { useRewardedAd } from '../ads/useRewardedAd';
import { claimRewardCredit, isRewardEndpointAvailable } from './rewardClient';
import {
  addPendingReward,
  createRewardId,
  dropPendingReward,
  markRewardGranted,
  readRewardLedger,
  remainingRewards,
  type RewardLedger,
} from './rewardLedger';

interface UseRewardedCreditOptions {
  deviceId: string;
  /** 서버가 지급을 확인했을 때 (잔액이 바뀌었으니 화면을 새로 고쳐요) */
  onGranted: (balance?: number) => void;
  dailyLimit?: number;
  /** 리워드 광고 그룹 ID (기본값: 콘솔에서 발급받아 설정에 넣은 값) */
  adGroupId?: string;
}

export interface UseRewardedCreditResult {
  /** 광고 보상 버튼을 누를 수 있는 상태인지 */
  available: boolean;
  /** 보상 카드를 보여 줄지 (서버가 지급을 지원할 때만) */
  visible: boolean;
  /** 오늘 남은 보상 횟수 */
  remaining: number;
  /** 광고를 띄우거나 지급을 확인하는 중인지 */
  busy: boolean;
  /** 버튼 아래에 보여 줄 안내 */
  notice: string | null;
  clearNotice: () => void;
  /** 광고를 띄우고 보상을 청구해요 */
  claim: () => void;
}

/** 지급 확인이 늦어진 보상을 다시 물어보는 간격·횟수 */
const RETRY_DELAY_MS = 12 * 1000;
const RETRY_COUNT = 4;

/**
 * "광고 보고 무료 상담 1회 더 받기" 흐름을 관리하는 훅이에요.
 *
 * 1) 리워드 광고를 띄우고 `userEarnedReward`를 받았는지 확인 (dismissed면 지급 없음)
 * 2) 크레딧 서버 `POST /reward`로 지급을 청구 (같은 rewardId면 한 번만 지급)
 * 3) 지급이 확인되면 iframe을 새로 고쳐 Streamlit이 서버 잔액을 다시 읽게 해요
 *
 * 서버 확인이 늦으면 요청을 남겨 두고 잠시 뒤(또는 앱을 다시 열 때) 다시 확인해요.
 */
export function useRewardedCredit({
  deviceId,
  onGranted,
  dailyLimit = REWARD_DAILY_LIMIT,
  adGroupId = AD_GROUP_IDS.rewarded,
}: UseRewardedCreditOptions): UseRewardedCreditResult {
  const [ledger, setLedger] = useState<RewardLedger>(() => readRewardLedger());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [serverSupported, setServerSupported] = useState<boolean | null>(null);
  const busyRef = useRef(false);
  const onGrantedRef = useRef(onGranted);

  useEffect(() => {
    onGrantedRef.current = onGranted;
  }, [onGranted]);

  const handleReward = useCallback(() => {
    // 실제 지급은 광고 결과를 받은 뒤 서버 확인으로 해요. (여기서는 아무것도 지급하지 않아요)
  }, []);

  const { available: adAvailable, show: showAd } = useRewardedAd({
    adGroupId,
    onReward: handleReward,
  });
  const configured = adGroupId.trim().length > 0;
  const testBuild = isTestAdGroupId(adGroupId);

  // 크레딧 서버가 /reward를 제공하는지 한 번 확인해요. (테스트 빌드는 버튼을 보여 주고 QR로 확인)
  useEffect(() => {
    if (!configured || testBuild) {
      setServerSupported(testBuild ? true : null);
      return;
    }
    let cancelled = false;
    void isRewardEndpointAvailable().then((supported) => {
      if (!cancelled) setServerSupported(supported);
    });
    return () => {
      cancelled = true;
    };
  }, [configured, testBuild]);

  const remaining = remainingRewards(ledger, dailyLimit);

  /** 보상 카드를 띄울 수 있는 기본 조건 (광고 설정·남은 횟수·지급 서버) */
  const rewardReady = configured && remaining > 0 && (testBuild || serverSupported === true);

  /**
   * 보상 카드를 보여 줄지.
   *
   * - 크레딧 서버에 `/reward`가 없으면(지급 불가) 카드를 숨겨요. 광고만 보고 아무것도 못 받는 일을 막아요.
   * - 리워드 광고를 띄울 수 없을 때(에러 1005 광고 제한·미지원 기기·재고 없음 재시도 대기)도 카드 자체를 숨겨요.
   *   앱인토스 1005 안내("광고 버튼을 숨겨 주세요")에 맞춰, 눌러도 아무 일이 없는 회색 버튼을 남기지 않아요.
   *   (`busy`는 여기 넣지 않아요 — 광고를 보는 동안 카드가 사라지면 안 되니까요.)
   */
  const visible = rewardReady && adAvailable;

  const available = visible && !busy;

  /** 지급이 확인된 보상을 장부에 반영하고 화면을 새로 고쳐요. */
  const applyGranted = useCallback(
    (rewardId: string, balance?: number) => {
      setLedger(markRewardGranted(rewardId));
      setNotice(null);
      onGrantedRef.current(balance);
    },
    [],
  );

  const claim = useCallback(() => {
    if (busyRef.current || !available) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);

    const rewardId = createRewardId();
    setLedger(addPendingReward(rewardId));

    void (async () => {
      const adOutcome = await showAd();

      if (adOutcome.status !== 'rewarded') {
        setLedger(dropPendingReward(rewardId));
        setNotice(
          adOutcome.status === 'dismissed'
            ? '광고를 끝까지 봐야 보상을 받을 수 있어요.'
            : '지금은 광고를 볼 수 없어요. 잠시 뒤 다시 시도해 주세요.',
        );
        busyRef.current = false;
        setBusy(false);
        return;
      }

      setNotice('보상을 확인하고 있어요…');
      const outcome = await claimRewardCredit({
        deviceId,
        rewardId,
        unitType: adOutcome.unitType,
      });

      busyRef.current = false;
      setBusy(false);

      if (outcome.status === 'granted') {
        applyGranted(rewardId, outcome.balance);
        return;
      }

      if (outcome.status === 'pending') {
        // 광고는 봤으니 요청을 남겨 두고 다시 확인해요. (아래 재시도 effect)
        setNotice('보상 확인이 조금 늦어지고 있어요. 잠시 뒤 자동으로 반영돼요.');
        return;
      }

      setLedger(dropPendingReward(rewardId));
      setNotice('지금은 광고 보상을 받을 수 없어요. 다음에 다시 시도해 주세요.');
    })();
  }, [applyGranted, available, deviceId, showAd]);

  // 남아 있는(확인 중인) 보상을 잠시 뒤 다시 확인해요.
  useEffect(() => {
    if (ledger.pending.length === 0) return;

    let cancelled = false;
    let attempt = 0;
    let timer: number | undefined;

    const tick = async () => {
      attempt += 1;
      for (const rewardId of ledger.pending) {
        if (cancelled) return;
        const outcome = await claimRewardCredit({ deviceId, rewardId });
        if (cancelled) return;
        if (outcome.status === 'granted') {
          if (cancelled) return;
          applyGranted(rewardId, outcome.balance);
          return;
        }
        if (outcome.status === 'unsupported') {
          if (cancelled) return;
          setLedger(dropPendingReward(rewardId));
          return;
        }
      }

      if (!cancelled && attempt < RETRY_COUNT) {
        timer = window.setTimeout(() => void tick(), RETRY_DELAY_MS);
      }
    };

    timer = window.setTimeout(() => void tick(), RETRY_DELAY_MS);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [applyGranted, deviceId, ledger.pending]);

  const clearNotice = useCallback(() => setNotice(null), []);

  return { available, visible, remaining, busy, notice, clearNotice, claim };
}
