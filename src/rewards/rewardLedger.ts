/**
 * 광고 보상 장부 (이 기기에서 오늘 몇 번 받았는지 · 아직 확인 중인 요청)
 *
 * - 리워드 광고는 같은 사용자에게 무제한으로 열어 두지 않아요. 하루 상한(REWARD_DAILY_LIMIT)을 두고
 *   기기별로 localStorage에 남겨요.
 * - 보상 지급은 서버 확인이 필요해요. 광고는 봤는데 서버 확인이 늦거나 실패하면 요청을 `pending`에 남겨
 *   두었다가 앱을 다시 열 때(또는 잠시 뒤) 같은 `rewardId`로 다시 확인해요.
 *   같은 rewardId는 서버에서 한 번만 지급되므로 재시도해도 두 번 충전되지 않아요.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RewardLedger {
  /** 장부를 쓴 날짜 (YYYY-MM-DD) */
  date: string;
  /** 오늘 지급 완료된 보상 횟수 */
  granted: number;
  /** 아직 서버 확인이 끝나지 않은 보상 요청 ID */
  pending: string[];
}

export const REWARD_STORAGE_KEY = 'pet-longevity-ai.ad-rewards.v1';

/** 로컬 시간대 기준 날짜 키 (KST 기기에서는 한국 날짜) */
export function todayKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 저장된 문자열을 장부로 해석해요. 날짜가 지났거나 형식이 이상하면 오늘 기준 빈 장부예요. */
export function parseRewardLedger(raw: string | null | undefined, today: string = todayKey()): RewardLedger {
  const empty: RewardLedger = { date: today, granted: 0, pending: [] };
  if (!raw) return empty;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return empty;
    const record = data as Record<string, unknown>;
    if (record.date !== today) return empty;

    const granted =
      typeof record.granted === 'number' && Number.isFinite(record.granted) && record.granted > 0
        ? Math.floor(record.granted)
        : 0;
    const pending = Array.isArray(record.pending)
      ? record.pending.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : [];

    return { date: today, granted, pending: pending.slice(0, 10) };
  } catch {
    return empty;
  }
}

export function serializeRewardLedger(ledger: RewardLedger): string {
  return JSON.stringify({ date: ledger.date, granted: ledger.granted, pending: ledger.pending });
}

export function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readRewardLedger(
  storage: StorageLike | null = getDefaultStorage(),
  today: string = todayKey(),
): RewardLedger {
  if (!storage) return { date: today, granted: 0, pending: [] };
  try {
    return parseRewardLedger(storage.getItem(REWARD_STORAGE_KEY), today);
  } catch {
    return { date: today, granted: 0, pending: [] };
  }
}

function writeRewardLedger(storage: StorageLike | null, ledger: RewardLedger): RewardLedger {
  if (!storage) return ledger;
  try {
    storage.setItem(REWARD_STORAGE_KEY, serializeRewardLedger(ledger));
  } catch {
    // 저장 실패(사생활 보호 모드 등)는 이번 실행에만 반영돼요.
  }
  return ledger;
}

/** 오늘 남은 보상 횟수 */
export function remainingRewards(ledger: RewardLedger, dailyLimit: number): number {
  return Math.max(0, dailyLimit - ledger.granted);
}

/** 보상 요청을 시작할 때: 확인 중 목록에 넣어 둬요. */
export function addPendingReward(
  rewardId: string,
  storage: StorageLike | null = getDefaultStorage(),
  today: string = todayKey(),
): RewardLedger {
  const current = readRewardLedger(storage, today);
  if (current.pending.includes(rewardId)) return current;
  return writeRewardLedger(storage, { ...current, pending: [rewardId, ...current.pending].slice(0, 10) });
}

/**
 * 서버 지급이 확인됐을 때: 횟수를 올리고 확인 중 목록에서 빼요.
 *
 * 확인 중 목록에 없는 요청 ID(이미 반영된 보상)는 다시 세지 않아요.
 * (청구 응답과 재시도가 겹쳐도 한 번만 셈)
 */
export function markRewardGranted(
  rewardId: string,
  storage: StorageLike | null = getDefaultStorage(),
  today: string = todayKey(),
): RewardLedger {
  const current = readRewardLedger(storage, today);
  if (!current.pending.includes(rewardId)) return current;
  return writeRewardLedger(storage, {
    date: today,
    granted: current.granted + 1,
    pending: current.pending.filter((id) => id !== rewardId),
  });
}

/** 지급할 수 없는 요청(중간에 광고를 닫음·지원하지 않는 서버 등)을 정리해요. */
export function dropPendingReward(
  rewardId: string,
  storage: StorageLike | null = getDefaultStorage(),
  today: string = todayKey(),
): RewardLedger {
  const current = readRewardLedger(storage, today);
  return writeRewardLedger(storage, {
    ...current,
    pending: current.pending.filter((id) => id !== rewardId),
  });
}

/** 서버에 보낼 보상 요청 ID (같은 값이면 서버가 한 번만 지급해요) */
export function createRewardId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `reward-${crypto.randomUUID()}`;
    }
  } catch {
    // randomUUID를 못 쓰는 환경은 아래로 내려가요.
  }
  return `reward-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
