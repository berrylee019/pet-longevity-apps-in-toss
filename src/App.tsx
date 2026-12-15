import { useCallback, useEffect, useMemo, useState } from 'react';
import { SafeArea } from '@apps-in-toss/web-framework';
import { AdBanner } from './components/AdBanner';
import { HomeScreenShareCard } from './components/HomeScreenShareCard';
import { PaywallSheet } from './components/PaywallSheet';
import { StreamlitFrame } from './components/StreamlitFrame';
import { useFullScreenAd } from './ads/useFullScreenAd';
import { AD_GROUP_IDS } from './config/ads';
import { trackEvent, triggerReviewOnce } from './analytics/tossGrowth';
import { buildStreamlitUrl, PAYWALL_MESSAGE_TYPE, STREAMLIT_ORIGIN } from './config/app';
import { useCreditPurchase } from './iap/useCreditPurchase';
import { useRewardedCredit } from './rewards/useRewardedCredit';
import { getOrCreateDeviceId } from './utils/deviceId';

/** 결제 안내 토스트를 보여 주는 시간 */
const TOAST_MS = 3500;

export function App() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [reloadToken, setReloadToken] = useState(0);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [bottomInset, setBottomInset] = useState(0);

  // 전면형 광고: 사용자 흐름을 끊지 않는 지점(페이월을 닫았을 때)에만, 3분 쿨다운으로 노출해요.
  const { show: showInterstitialAd } = useFullScreenAd({ adGroupId: AD_GROUP_IDS.interstitial });

  /** 크레딧이 실제로 충전됐을 때: Streamlit 화면을 새로 띄워 잔액을 바로 반영해요. */
  const handleGranted = useCallback(() => {
    setPaywallOpen(false);
    setReloadToken(Date.now());
    // 핵심 지표: 유료 상담 크레딧이 실제로 충전된 것만 남겨요. (주문번호·결제금액은 보내지 않아요)
    trackEvent('pet_action_completed', { action: 'iap_purchase' });
    // 결제로 가치를 확인한 직후라, 세션에 한 번만 리뷰를 청해요. (시트는 이미 닫혔고 전면 광고는 이 지점에 없어요)
    void triggerReviewOnce('pet_action_completed');
  }, []);

  const { busySku, notice, clearNotice, purchase } = useCreditPurchase({ deviceId, onGranted: handleGranted });

  /**
   * 광고 보상: 광고를 끝까지 본 경우(userEarnedReward)에만 서버에 크레딧 지급을 청구하고,
   * 지급이 확인되면 화면을 새로 띄워 Streamlit이 서버 잔액을 다시 읽게 해요.
   */
  const handleRewardGranted = useCallback((balance?: number) => {
    setPaywallOpen(false);
    setReloadToken(Date.now());
    setToast(
      typeof balance === 'number' && balance > 0
        ? `무료 상담 1회가 충전됐어요. (남은 ${balance}회)`
        : '무료 상담 1회가 충전됐어요.',
    );
    // 핵심 지표: 광고를 끝까지 보고 보상을 받은 것만 남겨요.
    trackEvent('pet_action_completed', { action: 'ad_reward' });
    void triggerReviewOnce('pet_action_completed');
  }, []);

  const reward = useRewardedCredit({ deviceId, onGranted: handleRewardGranted });
  const { notice: rewardNotice, clearNotice: clearRewardNotice } = reward;

  // 앱인토스 SafeArea(하단 홈 인디케이터)만큼 배너 아래 여백을 둬요.
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    try {
      const insets = SafeArea.get();
      if (insets && typeof insets.bottom === 'number') setBottomInset(Math.max(0, insets.bottom));
      if (typeof SafeArea.subscribe === 'function') {
        unsubscribe = SafeArea.subscribe({
          onEvent: (next) => {
            if (next && typeof next.bottom === 'number') setBottomInset(Math.max(0, next.bottom));
          },
        });
      }
    } catch {
      // 일반 브라우저 등 SafeArea가 없는 환경은 0으로 둬요.
    }
    return () => {
      try {
        unsubscribe?.();
      } catch {
        // 해제 중 오류는 무시
      }
    };
  }, []);

  // Streamlit 앱이 크레딧 소진을 알리면(SHOW_PAYWALL) 결제 바텀시트를 열어요.
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // components.html로 그려진 내부 iframe(srcdoc)은 origin이 'null'로 오므로 함께 받아요.
      const originOk = event.origin === STREAMLIT_ORIGIN || event.origin === 'null' || event.origin === '';
      if (!originOk) return;

      const data = event.data as { type?: unknown } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type !== PAYWALL_MESSAGE_TYPE) return;

      // 새 요청이면 이전 안내(취소·실패 문구)는 지우고 열어요.
      clearNotice();
      clearRewardNotice();
      setPaywallOpen(true);
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [clearNotice, clearRewardNotice]);

  // 결제 안내는 3.5초 뒤 사라져요.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // 시트가 닫힌 뒤 도착한 안내(지연 충전 등)는 토스트로 보여 줘요.
  useEffect(() => {
    if (!paywallOpen && notice) setToast(notice);
  }, [notice, paywallOpen]);

  // 광고 보상 안내(중간에 닫음·확인 중·실패)도 시트 밖에서는 토스트로 보여 줘요.
  useEffect(() => {
    if (paywallOpen || !rewardNotice) return;
    setToast(rewardNotice);
    clearRewardNotice();
  }, [paywallOpen, rewardNotice, clearRewardNotice]);

  const handleClosePaywall = useCallback(() => {
    if (busySku) return;
    setPaywallOpen(false);
    clearNotice();
    clearRewardNotice();
    // 결제를 마치지 않고 닫은 직후: 사용자가 앱으로 돌아오는 자연스러운 지점이라 전면 광고를 시도해요.
    // (3분 쿨다운, 앱 진입 직후·결제 진행 중에는 호출하지 않아요.)
    showInterstitialAd();
  }, [busySku, clearNotice, clearRewardNotice, showInterstitialAd]);

  const streamlitUrl = useMemo(() => buildStreamlitUrl(deviceId, reloadToken || undefined), [deviceId, reloadToken]);

  return (
    <div className="app">
      <main className="app-main">
        <StreamlitFrame src={streamlitUrl} reloadKey={reloadToken} showLoading />
      </main>

      <div className="bottom-area" style={{ paddingBottom: bottomInset }}>
        {/* 홈 화면 추가·공유 안내: 상담 화면을 가리지 않게 한 줄로 시작하는 카드예요. (자동 팝업 아님) */}
        <HomeScreenShareCard compact />
        <AdBanner />
      </div>

      <PaywallSheet
        open={paywallOpen}
        busySku={busySku}
        notice={notice}
        onClose={handleClosePaywall}
        onSelect={purchase}
        reward={{
          visible: reward.visible,
          available: reward.available,
          remaining: reward.remaining,
          busy: reward.busy,
          notice: reward.notice,
          onClaim: reward.claim,
        }}
      />

      {toast ? (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

export default App;
