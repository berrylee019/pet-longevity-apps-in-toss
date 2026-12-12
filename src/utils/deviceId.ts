import { DEVICE_ID_STORAGE_KEY } from '../config/app';

/**
 * 기기 식별자(device_id)를 만들고 이어서 써요.
 *
 * - Streamlit 앱과 크레딧 서버가 같은 값을 봐야 하므로 localStorage에 영속화해요.
 * - 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 이 실행 동안만 쓰는 값을 돌려줘요.
 */
let memoryFallback: string | null = null;

function createId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // randomUUID를 못 쓰는 환경은 아래로 내려가요.
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `pet-${Date.now().toString(36)}-${random}`;
}

function isValidId(value: string | null): value is string {
  return typeof value === 'string' && value.trim().length >= 8;
}

export function getOrCreateDeviceId(): string {
  if (memoryFallback) return memoryFallback;

  try {
    const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (isValidId(stored)) {
      memoryFallback = stored;
      return stored;
    }

    const created = createId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    memoryFallback = created;
    return created;
  } catch {
    memoryFallback = memoryFallback ?? createId();
    return memoryFallback;
  }
}
