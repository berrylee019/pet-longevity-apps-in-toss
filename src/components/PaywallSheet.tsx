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
 * - 맨 위에 "광고 보고 무료 상담 1회 더 받기" 카드를 둬요.
 *   사용자가 광고를 보기 전에 무엇을 받는지 알 수 있게 문구로 먼저 알려 주고, 광고를 끝까지 봐야 보상이 지급돼요.
 *   광고를 띄울 수 없는 상태(1005 광고 제한 등)면 카드를 숨겨요. (누를 수 없는 회색 버튼 금지)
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
          무료 상담을 모두 사용했어요
        </h2>
        <p className="sheet-desc">상담 횟수를 충전하고 계속 이용하시겠어요?</p>

        {notice ? <div className="sheet-notice">{notice}</div> : null}

        {/*
         * 광고 보상 카드는 "지금 누를 수 있을 때"만 보여 줘요.
         * 1005(광고 제한)처럼 광고를 띄울 수 없는 상태에서는 카드 자체를 숨겨요. (앱인토스 1005 안내)
         * 광고를 보거나 보상 확인 중일 때(busy)만 버튼이 잠긴 채로 남아요.
         */}
        {reward.visible && (reward.available || reward.busy) ? (
          <section className="reward-card" aria-labelledby="reward-title">
            <p className="reward-head">
              <span className="sheet-ad-badge">광고 안내</span>
              <span className="reward-title" id="reward-title">
                광고 보고 무료 상담 1회 더 받기
              </span>
            </p>
            <p className="reward-desc">
              짧은 광고를 끝까지 보면 상담 1회가 추가돼요. (오늘 {reward.remaining}회 가능)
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
          충전한 상담 횟수는 이 기기에 저장돼요.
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
