import { VERIFY_SERVER_URL } from '../config/app';

/**
 * 리워드 광고 보상 지급 (크레딧 서버 연동)
 *
 * 분석 크레딧은 이 앱(껍데기)이 아니라 검증 서버가 관리해요. 그래서 광고 보상도 서버가 크레딧을
 * 올려 줘야 실제로 반영돼요.
 *
 *   POST {VERIFY_SERVER_URL}/reward
 *   { "deviceId": "...", "rewardId": "reward-<uuid>", "unitType": "coin", "unitAmount": 1 }
 *   → 200 { "granted": true, "balance": 4 }  (또는 { "status": "GRANTED", "balance": 4 })
 *
 * - `rewardId`는 기기에서 만든 요청 ID예요. 같은 값으로 다시 보내면 서버가 **한 번만** 지급하도록
 *   멱등 처리해야 해요. (광고는 봤는데 응답을 못 받아 재시도하는 경우 두 번 충전되지 않게)
 * - 서버에 이 엔드포인트가 아직 없으면 404가 와요. 그때는 보상을 지급할 수 없다고 정직하게 안내하고
 *   광고 보상 버튼을 숨겨요. (광고만 보고 아무것도 못 받는 일을 막아요)
 */

export type RewardClaimStatus =
  /** 서버가 지급을 확인했어요 */
  | 'granted'
  /** 확인이 늦거나 일시 오류: 같은 rewardId로 다시 확인하면 돼요 */
  | 'pending'
  /** 이 서버에서는 광고 보상을 지급할 수 없어요 (엔드포인트 없음) */
  | 'unsupported';

export interface RewardClaimOutcome {
  status: RewardClaimStatus;
  /** 지급 후 잔액(서버가 알려 줄 때만) */
  balance?: number;
  /** 서버 상태 문자열 또는 오류 표시 (디버깅·안내용) */
  detail?: string;
}

export interface ClaimRewardParams {
  deviceId: string;
  rewardId: string;
  unitType?: string;
  unitAmount?: number;
}

const SUCCESS_STATUSES = new Set(['GRANTED', 'COMPLETED', 'COMPLETE', 'SUCCESS', 'SUCCEEDED', 'OK', 'ALREADY_GRANTED']);
const PENDING_STATUSES = new Set(['PENDING', 'PROCESSING', 'IN_PROGRESS', 'RETRY', 'UNKNOWN']);

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** HTTP 응답을 지급 결과로 해석해요. (순수 함수) */
export function interpretRewardResponse(httpStatus: number, body: unknown): RewardClaimOutcome {
  const data: Record<string, unknown> = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const status = typeof data.status === 'string' ? data.status.trim().toUpperCase() : '';
  const balance = readNumber(data.balance);

  // 엔드포인트가 없는 서버
  if (httpStatus === 404 || httpStatus === 405 || httpStatus === 501) {
    return { status: 'unsupported', detail: `HTTP_${httpStatus}` };
  }

  if (data.granted === true || SUCCESS_STATUSES.has(status)) {
    return { status: 'granted', balance, detail: status || 'GRANTED' };
  }

  if (httpStatus >= 500 || PENDING_STATUSES.has(status) || (httpStatus === 200 && data.granted === undefined)) {
    return { status: 'pending', balance, detail: status || `HTTP_${httpStatus}` };
  }

  // 400·422 등은 다시 보내도 같은 결과예요. (요청 형식 문제)
  return { status: 'unsupported', balance, detail: status || `HTTP_${httpStatus}` };
}

async function requestClaim(params: ClaimRewardParams, timeoutMs: number): Promise<RewardClaimOutcome> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${VERIFY_SERVER_URL}/reward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: params.deviceId,
        rewardId: params.rewardId,
        unitType: params.unitType ?? 'coin',
        unitAmount: params.unitAmount ?? 1,
      }),
      signal: controller.signal,
    });

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return interpretRewardResponse(response.status, body);
  } catch (error) {
    // 네트워크 오류·타임아웃: 광고는 이미 봤으니 "확인 중"으로 남겨 재시도해요.
    console.warn('[reward] 보상 지급 서버에 연결하지 못했어요.', error);
    return { status: 'pending', detail: 'NETWORK_ERROR' };
  } finally {
    window.clearTimeout(timer);
  }
}

/** 광고 보상을 서버에 청구해요. (Render 무료 플랜 콜드스타트를 고려해 한 번 더 시도) */
export async function claimRewardCredit(
  params: ClaimRewardParams,
  options: { timeoutMs?: number; attempts?: number } = {},
): Promise<RewardClaimOutcome> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const attempts = options.attempts ?? 2;

  let outcome: RewardClaimOutcome = { status: 'pending', detail: 'NOT_TRIED' };

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    outcome = await requestClaim(params, timeoutMs);
    if (outcome.status !== 'pending') return outcome;
    if (attempt < attempts - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }
  }

  return outcome;
}

/** 한 번 확인한 서버 지원 여부는 이 실행 동안 기억해요. */
let supportCache: boolean | null = null;

/**
 * 크레딧 서버가 `/reward`를 제공하는지 확인해요.
 *
 * 서버의 OpenAPI 문서(`GET /openapi.json`, FastAPI)에 `/reward` 경로가 있는지만 봐요.
 * 없으면 광고 보상 버튼을 숨겨서, 광고만 보고 아무것도 못 받는 상황을 만들지 않아요.
 * (확인에 실패하면 그때는 버튼을 보여 주지 않아요. 다음 실행에서 다시 확인해요.)
 */
export async function isRewardEndpointAvailable(options: { timeoutMs?: number } = {}): Promise<boolean> {
  if (supportCache !== null) return supportCache;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const response = await fetch(`${VERIFY_SERVER_URL}/openapi.json`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return false;

    const body: unknown = await response.json();
    const paths = body && typeof body === 'object' ? (body as { paths?: unknown }).paths : undefined;
    const available = Boolean(paths && typeof paths === 'object' && '/reward' in (paths as Record<string, unknown>));
    // 확인이 된 경우(있음/없음)만 기억해요. 서버가 잠들어 있었으면 다음에 다시 물어봐요.
    supportCache = available;
    return available;
  } catch (error) {
    console.warn('[reward] 크레딧 서버의 보상 지원 여부를 확인하지 못했어요.', error);
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/** 테스트에서 지원 여부 캐시를 비울 때 써요. */
export function resetRewardSupportCache(): void {
  supportCache = null;
}
