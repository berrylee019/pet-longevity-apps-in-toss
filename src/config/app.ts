/**
 * 앱 전역 상수 (외부 URL·저장 키·메시지 타입을 한 곳에서 관리해요)
 *
 * - Streamlit 앱이 `device_id` 쿼리 파라미터로 기기를 식별하고,
 *   크레딧이 0이면 `window.top.postMessage({ type: 'SHOW_PAYWALL' }, '*')`를 보내요.
 * - 크레딧/결제 검증 서버는 FastAPI(Render)이고 다음 엔드포인트를 써요.
 *   · GET  /credits/{device_id}
 *   · POST /consume
 *   · POST /verify-order  { orderId, sku, deviceId }
 */

/** AI 수의사 Streamlit 앱 주소 */
export const STREAMLIT_BASE_URL = 'https://pet-longevity-ai.streamlit.app/';

/** iframe 메시지 origin 검증에 쓰는 Streamlit origin */
export const STREAMLIT_ORIGIN = 'https://pet-longevity-ai.streamlit.app';

/** 크레딧·결제 검증 서버 주소 */
export const VERIFY_SERVER_URL = 'https://pet-longevity-verify-server.onrender.com';

/** 기기 식별자를 보관하는 localStorage 키 */
export const DEVICE_ID_STORAGE_KEY = 'pet-longevity-ai.device-id';

/** Streamlit 앱이 보내는 페이월 요청 메시지 타입 */
export const PAYWALL_MESSAGE_TYPE = 'SHOW_PAYWALL';

/** iframe URL을 만들어요. `reloadToken`이 바뀌면 Streamlit이 새 세션으로 다시 실행돼요. */
export function buildStreamlitUrl(deviceId: string, reloadToken?: number): string {
  const url = new URL(STREAMLIT_BASE_URL);
  url.searchParams.set('device_id', deviceId);
  url.searchParams.set('embed', 'true');
  if (typeof reloadToken === 'number') {
    url.searchParams.set('refresh', String(reloadToken));
  }
  return url.toString();
}
