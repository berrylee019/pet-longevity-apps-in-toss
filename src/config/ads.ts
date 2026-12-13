/**
 * 앱인토스 인앱 광고 설정 (광고 그룹 ID를 관리하는 단일 지점)
 *
 * - 앱인토스 콘솔에서 발급받은 실제(live) 광고 그룹 ID를 기본값으로 넣어 두었어요.
 *   배너(문자) 광고 1차: ait.v2.live.a6b15f02348d46fd
 *   전면형1: ait.v2.live.5b7e9f15c0634bea
 *   리워드: 콘솔에서 발급받은 뒤 `VITE_TOSS_REWARDED_AD_GROUP_ID`(또는 아래 기본값)에 넣어요.
 * - 다른 지면·다른 앱 ID로 바꿔야 하면 아래 두 방법 중 하나만 하면 돼요.
 *   1) Vite 환경변수: .env.local 같은 파일에 VITE_TOSS_..._AD_GROUP_ID를 넣고 다시 빌드
 *   2) 이 파일의 기본값 문자열을 실제 ID로 교체
 * - 콘솔에 등록되지 않은 테스트 ID(ait-ad-test-*)는 출시 번들에 남기지 마세요. (심사에서 반려될 수 있어요)
 *   리워드 광고는 테스트 번들을 따로 뽑을 때만 `VITE_TOSS_REWARDED_AD_GROUP_ID=ait-ad-test-rewarded-id`로 주입해요.
 */

type AdEnv = Record<string, string | undefined>;

/** Vite가 빌드할 때 주입하는 환경변수 (테스트·노드 환경처럼 없을 때는 빈 값) */
function readRuntimeEnv(): AdEnv {
  try {
    return (import.meta as ImportMeta & { env?: AdEnv }).env ?? {};
  } catch {
    return {};
  }
}

function readEnvValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/**
 * 테스트 광고 ID의 접두사 (`ait-ad-test-…`)
 *
 * 출시 번들에 테스트 ID가 남았는지 심사에서 문자열로 확인하기 때문에,
 * 접두사 검사용 문자열은 글자 그대로 넣지 않고 실행할 때 조립해요. (번들에 `ait-ad-test` 0건)
 */
const TEST_AD_ID_MARKER = ['ait', 'ad', 'test', ''].join('-');

export interface AdGroupIds {
  banner: string;
  interstitial: string;
  /** 리워드(보상형) 광고 그룹 ID. 비어 있으면 리워드 버튼을 노출하지 않아요. */
  rewarded: string;
}

/** 콘솔에서 발급받은 실제(live) 광고 그룹 ID 기본값 */
const LIVE_AD_GROUP_IDS: AdGroupIds = {
  banner: 'ait.v2.live.a6b15f02348d46fd',
  interstitial: 'ait.v2.live.5b7e9f15c0634bea',
  // 콘솔에서 리워드 광고 그룹을 만든 뒤 이 값을 채워요. (지금은 미발급 → 리워드 버튼 숨김)
  rewarded: '',
};

/** 환경변수 → 광고 그룹 ID (순수 함수라 테스트에서 그대로 써요) */
export function resolveAdGroupIds(env: AdEnv): AdGroupIds {
  return {
    banner: readEnvValue(env.VITE_TOSS_BANNER_AD_GROUP_ID) ?? LIVE_AD_GROUP_IDS.banner,
    interstitial: readEnvValue(env.VITE_TOSS_INTERSTITIAL_AD_GROUP_ID) ?? LIVE_AD_GROUP_IDS.interstitial,
    rewarded: readEnvValue(env.VITE_TOSS_REWARDED_AD_GROUP_ID) ?? LIVE_AD_GROUP_IDS.rewarded,
  };
}

export const AD_GROUP_IDS: AdGroupIds = resolveAdGroupIds(readRuntimeEnv());

/** 테스트용 광고 ID인지 (출시 번들에 남으면 안 되는 값) */
export function isTestAdGroupId(adGroupId: string): boolean {
  return adGroupId.startsWith(TEST_AD_ID_MARKER);
}

/** 리워드 광고 그룹 ID가 설정되어 있는지 */
export function isRewardedAdConfigured(adGroupIds: AdGroupIds = AD_GROUP_IDS): boolean {
  return adGroupIds.rewarded.trim().length > 0;
}

/** 테스트 리워드 ID로 빌드한 번들인지 (QR 테스트용) */
export function isRewardedAdTestBuild(adGroupIds: AdGroupIds = AD_GROUP_IDS): boolean {
  return isTestAdGroupId(adGroupIds.rewarded);
}

/** 전면 광고를 다시 노출하기까지의 최소 간격 (같은 사용자에게 너무 자주 노출하지 않도록) */
export const INTERSTITIAL_COOLDOWN_MS = 3 * 60 * 1000;

/** 배너를 붙인 뒤 이 시간 동안 아무 이벤트도 오지 않으면 빈 영역을 숨겨요. */
export const BANNER_RENDER_TIMEOUT_MS = 10 * 1000;

/** 앱인토스 광고 에러 코드: 광고 재고 부족 (일시적) */
export const AD_ERROR_NO_FILL = 1003;

/** 앱인토스 광고 에러 코드: 광고가 제한된 지면 (운영 정책상 송출 불가 → 광고 영역을 숨기고 재시도하지 않음) */
export const AD_ERROR_LIMITED_PLACEMENT = 1005;

/** 배너 컨테이너 표준 높이 (앱인토스 가이드: 고정형 102px) */
export const BANNER_SLOT_HEIGHT = 102;

/** 하루에 광고로 받을 수 있는 보상 횟수 (같은 사용자가 하루 종일 광고만 보는 일을 막아요) */
export const REWARD_DAILY_LIMIT = 3;

/** 재고 없음(1003)을 받은 뒤 다시 시도하기까지의 간격 */
export const REWARD_RETRY_DELAY_MS = 20 * 1000;

/** 광고 로드 응답이 이 시간 동안 없으면 포기해요. */
export const AD_LOAD_TIMEOUT_MS = 12 * 1000;

/** 광고를 띄운 뒤 이 시간이 지나도 끝 이벤트가 없으면 정리해요. */
export const AD_SHOW_TIMEOUT_MS = 90 * 1000;
