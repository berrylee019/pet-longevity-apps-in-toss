import { VERIFY_SERVER_URL } from '../config/app';

/**
 * 결제 검증 서버(`/verify-order`) 연동
 *
 * 서버 요청: `POST /verify-order` `{ orderId, sku, deviceId }`
 * 서버 응답 예: `{ granted: false, status: "NOT_FOUND" }` (없는 주문으로 시험했을 때 실제 응답)
 *
 * 응답 본문의 정확한 성공 형식은 실제 결제 전에는 확정할 수 없어서,
 * `granted === true` 또는 성공을 뜻하는 `status` 값이면 지급 성공으로 판단해요.
 */

export interface VerifyOrderParams {
  orderId: string;
  sku: string;
  deviceId: string;
}

export interface VerifyOutcome {
  /** 크레딧 지급이 서버에서 확인·완료됐는지 */
  granted: boolean;
  /** 서버가 돌려준 상태 문자열(대문자) 또는 추정 상태 */
  status: string;
  /** 다시 시도하면 성공할 수 있는지 (재고·콜드스타트·일시 오류) */
  retryable: boolean;
  /** 서버가 알려 준 잔액(있을 때만) */
  balance?: number;
}

/** 성공으로 해석하는 status 값들 */
const SUCCESS_STATUSES = new Set([
  'GRANTED',
  'COMPLETED',
  'COMPLETE',
  'SUCCESS',
  'SUCCEEDED',
  'OK',
  'ALREADY_GRANTED',
  'ALREADY_COMPLETED',
]);

/** 아직 처리 중이라 조금 뒤 다시 물어보면 되는 status 값들 */
const RETRYABLE_STATUSES = new Set([
  'NOT_FOUND',
  'PENDING',
  'PROCESSING',
  'PAYMENT_PENDING',
  'IN_PROGRESS',
  'UNKNOWN',
]);

interface VerifyResponseBody {
  granted?: unknown;
  status?: unknown;
  balance?: unknown;
  message?: unknown;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** HTTP 응답을 지급 결과로 해석해요. (순수 함수라 테스트에서 그대로 써요) */
export function interpretVerifyResponse(httpStatus: number, body: unknown): VerifyOutcome {
  const data: VerifyResponseBody = body && typeof body === 'object' ? (body as VerifyResponseBody) : {};
  const status = typeof data.status === 'string' ? data.status.trim().toUpperCase() : '';
  const grantedFlag = data.granted === true;
  const balance = readNumber(data.balance);

  if (grantedFlag || SUCCESS_STATUSES.has(status)) {
    return { granted: true, status: status || 'GRANTED', retryable: false, balance };
  }

  if (httpStatus >= 500 || RETRYABLE_STATUSES.has(status)) {
    return { granted: false, status: status || `HTTP_${httpStatus}`, retryable: true, balance };
  }

  return { granted: false, status: status || `HTTP_${httpStatus}`, retryable: false, balance };
}

async function requestVerifyOrder(params: VerifyOrderParams, timeoutMs: number): Promise<VerifyOutcome> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${VERIFY_SERVER_URL}/verify-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: params.orderId,
        sku: params.sku,
        deviceId: params.deviceId,
      }),
      signal: controller.signal,
    });

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return interpretVerifyResponse(response.status, body);
  } catch (error) {
    // 네트워크 오류·타임아웃: 결제는 이미 끝났을 수 있으니 "지급 미확인"으로 남겨 재시도해요.
    console.warn('[iap] 결제 검증 서버에 연결하지 못했어요.', error);
    return { granted: false, status: 'NETWORK_ERROR', retryable: true };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * 결제 건의 크레딧 지급을 서버에 확인해요.
 * Render 무료 플랜은 첫 요청이 느릴 수 있어(콜드스타트) 타임아웃을 넉넉히 두고,
 * 일시 오류면 한 번 더 시도해요.
 */
export async function verifyOrder(
  params: VerifyOrderParams,
  options: { timeoutMs?: number; attempts?: number } = {},
): Promise<VerifyOutcome> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const attempts = options.attempts ?? 2;

  let outcome: VerifyOutcome = { granted: false, status: 'NOT_TRIED', retryable: true };

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    outcome = await requestVerifyOrder(params, timeoutMs);
    if (outcome.granted) return outcome;
    if (!outcome.retryable) return outcome;
    if (attempt < attempts - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }
  }

  return outcome;
}
