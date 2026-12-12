import { CREDIT_PRODUCTS, formatWon, type CreditProduct } from '../config/products';

interface PaywallSheetProps {
  open: boolean;
  busySku: string | null;
  notice: string | null;
  onClose: () => void;
  onSelect: (product: CreditProduct) => void;
}

/**
 * 크레딧 소진 시 띄우는 결제 바텀시트예요.
 * Streamlit 앱이 `SHOW_PAYWALL` 메시지를 보내면 App이 이 시트를 열어요.
 */
export function PaywallSheet({ open, busySku, notice, onClose, onSelect }: PaywallSheetProps) {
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

        <button type="button" className="sheet-close" disabled={busy} onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
