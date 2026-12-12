# AI 수의사 (앱인토스 미니앱)

반려동물 사진 두 장(옆모습·윗모습)으로 노화 건강 리포트를 만들어 주는 **AI 수의사**의 앱인토스 프론트엔드예요.
분석 화면은 기존 Streamlit 앱을 iframe으로 그대로 띄우고, 그 위에 **인앱결제(크레딧 충전 3종)** 와 **인앱 광고(배너·전면)** 를 얹었어요.

- `appName`: `pet-longevity-ai`
- Streamlit 앱: <https://pet-longevity-ai.streamlit.app/>
- 크레딧·결제 검증 서버: <https://pet-longevity-verify.onrender.com>
- SDK: `@apps-in-toss/web-framework` `^3.13.0` (React 18 + Vite 6 + TypeScript)

## 화면 구성

```
┌─────────────────────────────┐
│  (앱인토스 내비게이션 바)    │
├─────────────────────────────┤
│                             │
│   Streamlit iframe          │  ← ?device_id=…&embed=true
│   (사진 업로드·분석·PDF)     │
│                             │
├─────────────────────────────┤
│  배너 광고 (100% × 102px)    │  ← SafeArea 위, 그릴 수 없으면 완전히 숨김
└─────────────────────────────┘
        ↑ 크레딧 0이면 Streamlit이 SHOW_PAYWALL → 결제 바텀시트
```

## 빠른 시작

```bash
npm install
npm run typecheck     # tsc --noEmit
npm test              # vitest (설정·검증 응답 해석 단위 테스트)
npm run dev           # 로컬 개발 (@apps-in-toss/devtools가 SDK를 모킹)
npm run build         # vite build && ait build → pet-longevity-ai.ait
```

## 인앱결제 (크레딧 충전)

### 상품 (SKU는 콘솔 등록값과 동일해야 해요)

| 상품 | SKU | 금액 |
| --- | --- | --- |
| 5회 이용권 | `ait.0000069189.cbde98f2.d14d3675b2.8801944047` | 1,100원 |
| 10회 이용권 | `ait.0000069189.a4fb5db6.9fb8aa47a0.8802025951` | 1,980원 |
| 30회 이용권 | `ait.0000069189.bcbe6ad1.007ff5e484.8802100329` | 4,950원 |

상품 정의는 `src/config/products.ts` 한 곳에서 관리해요.

### 결제 흐름

1. Streamlit 앱이 크레딧 0을 확인하면 `window.top.postMessage({ type: 'SHOW_PAYWALL' }, '*')`를 보내요.
   (`components.html`로 그려진 내부 iframe은 origin이 `null`로 오기 때문에, 리스너는 Streamlit origin과 `null`을 함께 받아요.)
2. App이 결제 바텀시트를 열어요. 문구는 Streamlit과 같은 안내를 써요.
   "무료 분석을 모두 사용했어요 / 분석 횟수를 충전하고 계속 이용하시겠어요?" + 3개 상품 + 닫기
3. 상품을 누르면 `IAP.createOneTimePurchaseOrder({ options: { sku, processProductGrant } })`로 토스 결제창을 열어요.
4. `processProductGrant({ orderId })`에서 검증 서버 `POST /verify-order` `{ orderId, sku, deviceId }`를 호출해 지급을 확인해요.
   - `granted: true`(또는 성공 `status`) → `true`를 돌려주고 화면(iframe)을 새로 띄워 충전된 크레딧이 바로 반영돼요.
   - 확인이 늦거나 네트워크 오류 → `false`를 돌려 **주문을 미지급으로 남기고**, 12초 간격으로 최대 5번 다시 확인해요.
     그래도 안 되면 앱을 다시 열 때 `IAP.getPendingOrders()`로 미지급 주문을 찾아 마무리해요. (결제가 사라지지 않아요.)
   - 결제는 끝났는데 지급 확인만 늦은 경우 "결제는 완료됐어요. 충전 확인이 조금 늦어지고 있어 잠시 뒤 자동으로 반영돼요."로 안내해요.
5. 결제를 취소하면 "결제를 취소했어요."만 보여 주고 앱 기능은 그대로예요.

### 기기 식별자(device_id)

- `localStorage`(`pet-longevity-ai.device-id`)에 UUID를 만들어 계속 써요. Streamlit과 크레딧 서버가 같은 값을 봐요.
- iframe 주소: `https://pet-longevity-ai.streamlit.app/?device_id=<id>&embed=true` (결제 후 새로 고칠 때 `&refresh=<시각>` 추가)

## 인앱 광고 (`Ads` 도메인)

| 구분 | 환경변수 | 기본값(공식 테스트 ID) |
| --- | --- | --- |
| 배너(리스트형) | `VITE_TOSS_BANNER_AD_GROUP_ID` | `ait-ad-test-banner-id` |
| 전면형 | `VITE_TOSS_INTERSTITIAL_AD_GROUP_ID` | `ait-ad-test-interstitial-id` |

- **배너**: 하단 고정, 폭 100%·높이 102px, SafeArea 바로 위. `1003`(재고 없음)·`1005`(제한 지면)·초기화 실패·10초 무응답이면 영역을 `display: none`으로 숨겨 빈 공간이 남지 않아요.
- **전면형**: **페이월을 결제 없이 닫았을 때**만 시도해요. 앱 진입 직후·결제 진행 중에는 띄우지 않고, 최소 간격 3분(`INTERSTITIAL_COOLDOWN_MS`), `1005`를 받으면 그 세션에서는 다시 요청하지 않아요.
- `TossAds`·`GoogleAdMob`·함수형 `loadFullScreenAd`/`showFullScreenAd`(deprecated)는 쓰지 않아요.

실제 광고 그룹 ID를 발급받으면 `.env.local`에 환경변수를 넣고 다시 빌드하거나 `src/config/ads.ts` 기본값만 바꾸면 돼요.
**테스트 ID가 아닌 실제 ID로는 테스트하지 마세요** (광고 운영 정책 위반으로 제재될 수 있어요).

## 설정 파일

`apps-in-toss.config.ts`

```ts
appName: 'pet-longevity-ai'
navigationBar: { withBackButton: false, withHomeButton: true, withTitle: true, theme: 'light' }
webView: { allowsInlineMediaPlayback: true, bounces: false, pullToRefreshEnabled: false, overScrollMode: 'content' }
permissions: []
webBundleDir: 'dist'
```

## 빌드 결과 (2026-12-12)

```bash
npm run typecheck   # 통과
npm run build       # vite build + ait build 통과
# ● deploymentId: 01a26965-00ac-7974-b96a-43e1ea438d11
# ◆ pet-longevity-ai.ait 생성
```

## 출시 전에 확인할 것

1. **실제 결제 테스트** — 테스트 ID/콘솔 상품으로 토스 앱에서 1회 결제해 `processProductGrant` → `/verify-order` → 크레딧 반영까지 확인해야 해요. `/verify-order`의 성공 응답 형식은 실제 결제 전에는 확정할 수 없어 `granted: true` 또는 성공 `status`로 판정하도록 방어적으로 구현했어요.
2. **Streamlit iframe 세션 쿠키** — Streamlit Cloud는 세션 쿠키를 `SameSite=Lax`로 내려 줘요. 토스 웹뷰(Chromium)에서는 대개 동작하지만, 서드파티 쿠키를 막는 환경이면 iframe이 로그인 화면으로 되돌아갈 수 있어요. QR 테스트에서 반드시 확인해 주세요.
3. **Render 콜드스타트** — 무료 플랜은 첫 요청이 30초 이상 걸릴 수 있어요. 검증 호출 타임아웃은 15초 × 2회로 두었고, 실패해도 결제는 미지급 주문으로 남아 나중에 마무리돼요.
4. 콘솔 등록: `npm run build`로 만든 `pet-longevity-ai.ait`를 앱인토스 콘솔에 올리거나 `npx ait deploy --api-key <키>`로 배포한 뒤, QR(`intoss-private://`)로 최소 1회 테스트하고 검토를 요청하세요.

## 폴더 구조

```
src/
  App.tsx                 # iframe + 배너 + 페이월 + 전면광고 오케스트레이션
  components/
    StreamlitFrame.tsx    # Streamlit iframe (로딩·느린 경우 재시도 안내)
    PaywallSheet.tsx      # 크레딧 충전 바텀시트
    AdBanner.tsx          # 하단 배너 슬롯
  iap/useCreditPurchase.ts# 인앱결제·검증·미지급 주문 처리 훅
  ads/                    # 배너 초기화 관리, 전면광고 훅
  config/                 # app(URL·키), products(SKU), ads(광고 그룹 ID)
  utils/                  # deviceId, verifyClient(/verify-order)
tests/                    # 설정·검증 응답 해석 단위 테스트
```
