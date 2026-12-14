# AI 수의사 (앱인토스 미니앱)

반려동물 사진 두 장(옆모습·윗모습)으로 노화 건강 리포트를 만들어 주는 **AI 수의사**의 앱인토스 프론트엔드예요.
분석 화면은 기존 Streamlit 앱을 iframe으로 그대로 띄우고, 그 위에 **인앱결제(크레딧 충전 3종)** 와 **인앱 광고(배너·전면·리워드)** 를 얹었어요.

- `appName`: `pet-longevity-ai`
- Streamlit 앱: <https://pet-longevity-ai.streamlit.app/>
- 크레딧·결제 검증 서버: <https://pet-longevity-verify-server.onrender.com>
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

| 구분 | 환경변수 | 기본값(콘솔 발급 live ID) |
| --- | --- | --- |
| 배너(문자) 광고 1차 | `VITE_TOSS_BANNER_AD_GROUP_ID` | `ait.v2.live.a6b15f02348d46fd` |
| 전면형1 | `VITE_TOSS_INTERSTITIAL_AD_GROUP_ID` | `ait.v2.live.5b7e9f15c0634bea` |
| 리워드(보상형) | `VITE_TOSS_REWARDED_AD_GROUP_ID` | `ait.v2.live.dab73ac05fc34658` |

- **배너**: 하단 고정, 폭 100%·높이 102px, SafeArea 바로 위. `1003`(재고 없음)·`1005`(제한 지면)·초기화 실패·10초 무응답이면 영역을 `display: none`으로 숨겨 빈 공간이 남지 않아요.
- **전면형**: **페이월을 결제 없이 닫았을 때**만 시도해요. 앱 진입 직후·결제 진행 중에는 띄우지 않고, 최소 간격 3분(`INTERSTITIAL_COOLDOWN_MS`), `1005`를 받으면 그 세션에서는 다시 요청하지 않아요.
- **리워드형**: 아래 「리워드 광고」 참고.
- `TossAds`·`GoogleAdMob`·함수형 `loadFullScreenAd`/`showFullScreenAd`(deprecated)는 쓰지 않아요.

실제 광고 그룹 ID를 발급받으면 `.env.local`에 환경변수를 넣고 다시 빌드하거나 `src/config/ads.ts` 기본값만 바꾸면 돼요.
지금은 위 표의 live ID 세 개(배너·전면형·리워드)가 모두 `src/config/ads.ts` 기본값으로 들어 있어요. 출시 번들에는 `ait-ad-test-*` 문자열이 없어요(빌드 뒤 `.ait` 안 문자열 확인 + 테스트).

## 리워드(보상형) 광고 — "광고 보고 무료 상담 1회 더 받기"

분석 크레딧이 0이 되어 페이월이 뜰 때, 페이월 맨 위에 광고 보상 카드를 보여 줘요.

```
[광고 안내] 광고 보고 무료 상담 1회 더 받기
짧은 광고를 끝까지 보면 분석 1회가 추가돼요. (오늘 3회 가능)
[ 광고 보고 1회 받기 ]
```

### 동작 (보상은 `userEarnedReward`에서만)

1. 화면에 들어오면 리워드 광고를 미리 불러와요(`Ads.loadFullScreenAd`).
2. 버튼을 누르면 `Ads.showFullScreenAd`로 띄우고, 끝까지 본 경우에만 오는 **`userEarnedReward`** 이벤트를 기다려요.
   - `dismissed`만으로는 **지급하지 않아요**(앱인토스 규칙). 중간에 닫으면 "광고를 끝까지 봐야 보상을 받을 수 있어요."
3. `userEarnedReward`를 받으면 크레딧 서버 `POST /reward` `{deviceId, rewardId, unitType, unitAmount}`로 지급을 청구해요.
   - `rewardId`는 기기에서 만든 UUID로 **멱등** 처리해요(재시도해도 두 번 충전되지 않아요).
   - 지급이 확인되면 iframe을 새로 띄워 Streamlit이 서버 잔액을 다시 읽게 해요 → "무료 상담 1회가 충전됐어요."
   - 확인이 늦거나 네트워크 오류면 요청을 남겨 두고 12초 간격으로 최대 4번, 앱을 다시 열 때 한 번 더 확인해요.
4. 하루 보상 상한은 3회(`REWARD_DAILY_LIMIT`)예요. 기기 `localStorage`에 남겨요.
5. `1005`(제한 지면)를 받으면 그 세션에서는 카드를 숨기고, `1003`(재고 없음)이면 20초 뒤 다시 시도해요.
   어떤 경우에도 분석·결제 흐름은 막지 않아요.

### ✅ 지금 상태: 리워드 ID와 서버 `/reward` 모두 들어갔어요

리워드 광고 그룹 ID(`ait.v2.live.dab73ac05fc34658`)는 코드에 반영돼 있어요.
크레딧은 앱이 아니라 검증 서버가 관리해서, 서버가 지급해 주어야 보상이 실제로 반영돼요.
2026-12-14 새 서버(`pet-longevity-verify-server.onrender.com`)에 `/reward`가 배포돼 있고,
앱은 시작할 때 `/openapi.json`으로 지원 여부를 확인해 **있으면 보상 카드를 보여 주고, 없으면 숨겨요**.
광고만 보고 아무것도 못 받는 일을 만들지 않기 위해서예요.

- 계약과 예시 코드: [`docs/reward-endpoint.md`](docs/reward-endpoint.md)
- 서버에 `/reward`를 배포하면 앱을 다시 빌드하지 않아도 카드가 자동으로 나타나요.

### 테스트 (QR)

리워드 광고는 테스트 광고 ID로만 확인해요. (실제 ID로 테스트하면 정책 위반이에요)

```bash
VITE_TOSS_REWARDED_AD_GROUP_ID=ait-ad-test-rewarded-id npm run build
# → pet-longevity-ai.ait (테스트 번들) → 콘솔에 올려 QR로 확인
```

테스트 광고 ID는 `userEarnedReward.data.unitType/unitAmount`가 비어서 올 수 있어요.
그래서 앱은 광고가 알려 준 수량과 무관하게 **항상 1회**로 청구해요.

테스트 번들은 `downloads/pet-longevity-ai-reward-test.ait`로도 만들어 뒀어요. (출시용이 아니에요)
출시 번들은 `npm run build`(환경변수 없이)로 다시 뽑고, `.ait` 안에 `ait-ad-test`가 0건인지 확인해요.

### 광고 사전 안내 (심사 요구 사항)

전면 광고가 사용자가 예상하기 어려운 시점에 나오면 흐름이 끊겨서 심사에서 반려될 수 있어요(예: `global-ai-call` 반려 사유 "유저가 예상하기 어려운 시점에 광고가 노출돼요").
그래서 광고가 나올 수 있는 지점 **바로 앞 화면에 미리 안내해요.**

- 결제 바텀시트 `닫기` 버튼 바로 위에 `광고 안내 · 결제 없이 닫으면 짧은 광고가 표시될 수 있어요.` 안내 줄
- 바텀시트 배경을 눌러 닫는 경우에도 같은 전면 광고가 나오므로 "결제 없이 닫으면"으로 적었어요
- 문구는 "표시될 수 있어요"로 적어, 3분 쿨다운으로 광고가 건너뛰어지는 경우에도 틀린 안내가 되지 않게 했어요
- 결제·지급 확인·광고 노출 조건(닫은 직후 1회, 3분 쿨다운)은 그대로예요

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

## 빌드 결과 (2026-12-14)

```bash
npm run typecheck   # 통과
npm test            # 55개 통과 (광고 그룹 ID·리워드 광고·보상 장부·지급 응답 해석·보상 흐름·페이월 보상 카드)
npm run build       # vite build + ait build 통과
# ● deploymentId: 01a272c4-7f4f-7490-9a56-21b5da14ddaf
# ◆ pet-longevity-ai.ait 생성
```

`.ait` 내부(`sources/assets/*.js`)에서 확인: `ait.v2.live.a6b15f02348d46fd` 1회, `ait.v2.live.5b7e9f15c0634bea` 1회, `ait.v2.live.dab73ac05fc34658` 1회, `ait-ad-test` 0회.
출시용 번들은 `downloads/pet-longevity-ai.ait`로도 복사해 뒀어요. (리워드 live ID 포함)

## 빌드 결과 (2026-12-15 · 심사 반려 문구 수정)

앱인토스 반려 사유: "문구가 잘리지 않게 화면·버튼 디자인을 개선해 주세요 — 상단 본문 제목에서 'AI 수의사 노화 건강 리포트'의 '트'가 다음 줄로 넘어가요."

- 원인 위치는 이 껍데기 번들이 아니라 **Streamlit 본체 `berrylee019/Pet-Longevity-AI`의 `app.py`** 예요. `st.header("🐶 AI 수의사 노화 건강 리포트")`가 기본 h2(약 2.1rem)라 320px 폭에서 '리'까지 한 줄, '포트'가 다음 줄로 넘어갔어요.
- 수정: 제목을 `class="pet-app-title"`인 h2로 바꾸고 `font-size: clamp(15px, 5.6vw, 26px)` + `white-space: nowrap`을 줘서 320·360·375·390·430px 어느 폭에서도 한 줄로 보이게 했어요(Streamlit Cloud가 main 푸시로 자동 재배포).
- 이 저장소 코드는 바뀐 것이 없고, 콘솔 재검토 요청용으로 번들만 새로 뽑았어요.

```bash
npm test            # 71개 통과 (Node 22, 9개 파일)
npm run build       # vite build + ait build 통과
# ● deploymentId: 01a2764c-af72-7c4b-8e97-991aa2574b66
```

`.ait` 확인: `ait.v2.live.a6b15f02348d46fd`·`ait.v2.live.5b7e9f15c0634bea`·`ait.v2.live.dab73ac05fc34658` 각 1회, `ait-ad-test` 0회. 출시용 번들은 `downloads/pet-longevity-ai.ait`에 덮어썼어요.

## 출시 전에 확인할 것

1. **실제 결제 테스트** — 테스트 ID/콘솔 상품으로 토스 앱에서 1회 결제해 `processProductGrant` → `/verify-order` → 크레딧 반영까지 확인해야 해요. `/verify-order`의 성공 응답 형식은 실제 결제 전에는 확정할 수 없어 `granted: true` 또는 성공 `status`로 판정하도록 방어적으로 구현했어요.
2. **Streamlit iframe 세션 쿠키** — Streamlit Cloud는 세션 쿠키를 `SameSite=Lax`로 내려 줘요. 토스 웹뷰(Chromium)에서는 대개 동작하지만, 서드파티 쿠키를 막는 환경이면 iframe이 로그인 화면으로 되돌아갈 수 있어요. QR 테스트에서 반드시 확인해 주세요.
3. **Render 콜드스타트** — 무료 플랜은 첫 요청이 30초 이상 걸릴 수 있어요. 검증 호출 타임아웃은 15초 × 2회로 두었고, 실패해도 결제는 미지급 주문으로 남아 나중에 마무리돼요.
4. 콘솔 등록: `npm run build`로 만든 `pet-longevity-ai.ait`를 앱인토스 콘솔에 올리거나 `npx ait deploy --api-key <키>`로 배포한 뒤, QR(`intoss-private://`)로 최소 1회 테스트하고 검토를 요청하세요.

## 폴더 구조

```
src/
  App.tsx                 # iframe + 배너 + 페이월(+광고 보상 카드) + 전면광고 오케스트레이션
  components/
    StreamlitFrame.tsx    # Streamlit iframe (로딩·느린 경우 재시도 안내)
    PaywallSheet.tsx      # 크레딧 충전 바텀시트 (+ 광고 보상 카드)
    AdBanner.tsx          # 하단 배너 슬롯
  iap/useCreditPurchase.ts# 인앱결제·검증·미지급 주문 처리 훅
  ads/
    useFullScreenAd.ts    # 전면 광고 훅
    rewardedAdController.ts # 리워드 광고 상태 관리 (load→show, userEarnedReward 판정)
    useRewardedAd.ts      # 리워드 광고 React 훅
    bannerSdk.ts          # 배너 초기화
  rewards/
    useRewardedCredit.ts  # 광고 → 서버 지급 → 화면 새로고침 흐름
    rewardClient.ts       # POST /reward, /openapi.json 지원 확인
    rewardLedger.ts       # 하루 상한·확인 중 보상 장부(localStorage)
  config/                 # app(URL·키), products(SKU), ads(광고 그룹 ID·리워드 상한)
  utils/                  # deviceId, verifyClient(/verify-order)
docs/reward-endpoint.md   # 크레딧 서버에 추가할 /reward 계약·예시 코드
tests/                    # 설정·광고·리워드·검증 응답 해석·페이월 단위 테스트
```
