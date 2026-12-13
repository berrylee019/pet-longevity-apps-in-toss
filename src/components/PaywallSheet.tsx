import { CREDIT_PRODUCTS, formatWon, type CreditProduct } from '../config/products';

export interface PaywallRewardProps {
  /** 보상 카드를 보여 줄지 (광고 그룹 설정·서버 지급 지원이 확인된 경우만) */
  visible: boolean;
  /** 지금 광고를 띄울 수 있는지 */
  available: boolean;
  /** 오늘 남은 보상 횟수 */
  remaining: number;
  /** 광고·지급 확인 진행 중인지 */
  busy: boolean;
  /** 보상 카드 안에 보여 줄 안내 (닫음·확인 중·실패) */
  notice: string | null;
  onClaim: () => void;
}

interface PaywallSheetProps {
  open: boolean;
  busySku: string | null;
  notice: string | null;
  onClose: () => void;
  onSelect: (product: CreditProduct) => void;
  reward: PaywallRewardProps;
}

/**
 * 크레딧 소진 시 띄우는 결제 바텀시트예요.
 * Streamlit 앱이 `SHOW_PAYWALL` 메시지를 보내면 App이 이 시트를 열어요.
 *
 * - 맨 위에 "광고 보고 무료 상담 1회 더 받기" 카드를 둬요. 광고를 끝까지 봐야 보상이 지급되고,
 *   사용자가 광고를 보기 전에 무엇을 받는지 알 수 있게 문구로 먼저 알려 줘요.
 * - 아래쪽 [광고 안내]는 결제 없이 닫을 때 나가는 전면 광고 안내예요. (심사 요구 사항)
 */
export function PaywallSheet({ open, busySku, notice, onClose, onSelect, reward }: PaywallSheetProps) {
  if (!open) return null;

  const busy = busySku !== null;

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="paywall-title" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <h2 className="sheet-title" id="paywall-title">
          무료 분석을 모두 사용했어요
        </h2>
        <p className="sheet-desc">분석 횟수를 충전하고 계속 이용하시겠어요?</p>

        {notice ? <div className="sheet-notice">{notice}</div> : null}

        {reward.visible ? (
          <section className="reward-card" aria-labelledby="reward-title">
            <p className="reward-head">
              <span className="sheet-ad-badge">광고 안내</span>
              <span className="reward-title" id="reward-title">
                광고 보고 무료 상담 1회 더 받기
              </span>
            </p>
            <p className="reward-desc">
              짧은 광고를 끝까지 보면 분석 1회가 추가돼요. (오늘 {reward.remaining}회 가능)
            </p>
            {reward.notice ? (
              <p className="reward-notice" role="status" aria-live="polite">
                {reward.notice}
              </p>
            ) : null}
            <button
              type="button"
              className="reward-button"
              disabled={!reward.available || reward.busy}
              aria-busy={reward.busy}
              onClick={reward.onClaim}
            >
              {reward.busy ? '광고 확인 중…' : '광고 보고 1회 받기'}
            </button>
          </section>
        ) : null}

        <ul className="product-list">
          {CREDIT_PRODUCTS.map((product) => (
            <li key={product.sku}>
              <button
                type="button"
                className="product"
                disabled={busy}
                aria-busy={busySku === product.sku}
                onClick={() => onSelect(product)}
              >
                <span className="product-main">
                  <span className="product-title">
                    {product.title}
                    {product.badge ? <em className="product-badge">{product.badge}</em> : null}
                  </span>
                  <span className="product-sub">{product.perUseLabel}</span>
                </span>
                <span className="product-price">{busySku === product.sku ? '결제 중…' : formatWon(product.amount)}</span>
              </button>
            </li>
          ))}
        </ul>

        <p className="sheet-footnote">
          결제는 토스 앱에서 안전하게 진행돼요.
          <br />
          충전한 분석 횟수는 이 기기에 저장돼요.
        </p>

        {/*
         * 광고 사전 안내 (앱인토스 심사 요구 사항)
         * 결제 없이 닫으면 전면 광고가 나올 수 있어요. 사용자가 누르기 전에 알 수 있도록
         * 닫기 버튼 바로 위에 미리 적어 둬요. (3분 쿨다운으로 건너뛰는 경우도 있어 "표시될 수 있어요"로 적어요.)
         */}
        <p className="sheet-ad-notice">
          <span className="sheet-ad-badge">광고 안내</span>
          결제 없이 닫으면 짧은 광고가 표시될 수 있어요.
        </p>

        <button type="button" className="sheet-close" disabled={busy} onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
