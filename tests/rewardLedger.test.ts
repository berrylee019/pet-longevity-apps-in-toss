import { describe, expect, it } from 'vitest';
import {
  addPendingReward,
  createRewardId,
  dropPendingReward,
  markRewardGranted,
  parseRewardLedger,
  readRewardLedger,
  remainingRewards,
  REWARD_STORAGE_KEY,
  serializeRewardLedger,
  todayKey,
  type StorageLike,
} from '../src/rewards/rewardLedger';

function createStorage(): StorageLike & { values: Map<string, string>; fail?: boolean } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('광고 보상 장부', () => {
  it('오늘 날짜는 YYYY-MM-DD 형식이에요', () => {
    expect(todayKey(new Date(2026, 11, 14))).toBe('2026-12-14');
    expect(todayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('날짜가 지난 장부는 오늘 기준으로 초기화해요', () => {
    const raw = serializeRewardLedger({ date: '2026-12-13', granted: 3, pending: ['reward-a'] });
    expect(parseRewardLedger(raw, '2026-12-14')).toEqual({ date: '2026-12-14', granted: 0, pending: [] });
    expect(parseRewardLedger(raw, '2026-12-13')).toEqual({
      date: '2026-12-13',
      granted: 3,
      pending: ['reward-a'],
    });
  });

  it('망가진 저장값은 빈 장부로 봐요', () => {
    expect(parseRewardLedger(null, '2026-12-14')).toEqual({ date: '2026-12-14', granted: 0, pending: [] });
    expect(parseRewardLedger('not-json', '2026-12-14')).toEqual({ date: '2026-12-14', granted: 0, pending: [] });
    expect(parseRewardLedger('{"date":"2026-12-14","granted":-3}', '2026-12-14')).toEqual({
      date: '2026-12-14',
      granted: 0,
      pending: [],
    });
  });

  it('같은 요청 ID는 한 번만 지급으로 세요 (재시도로 두 번 충전되지 않게)', () => {
    const storage = createStorage();
    const today = '2026-12-14';

    addPendingReward('reward-1', storage, today);
    const granted = markRewardGranted('reward-1', storage, today);
    expect(granted.granted).toBe(1);

    // 같은 요청을 다시 지급 처리해도 횟수는 늘지 않아요.
    const again = markRewardGranted('reward-1', storage, today);
    expect(again.granted).toBe(1);
    expect(again.pending).toEqual([]);
  });

  it('광고를 닫았을 때는 확인 중 목록에서 빼고 횟수를 올리지 않아요', () => {
    const storage = createStorage();
    const today = '2026-12-14';

    addPendingReward('reward-2', storage, today);
    const dropped = dropPendingReward('reward-2', storage, today);
    expect(dropped.pending).toEqual([]);
    expect(dropped.granted).toBe(0);

    const stored = readRewardLedger(storage, today);
    expect(stored.granted).toBe(0);
  });

  it('남은 횟수는 하루 상한에서 지급 횟수를 뺀 값이에요', () => {
    expect(remainingRewards({ date: '2026-12-14', granted: 0, pending: [] }, 3)).toBe(3);
    expect(remainingRewards({ date: '2026-12-14', granted: 2, pending: [] }, 3)).toBe(1);
    expect(remainingRewards({ date: '2026-12-14', granted: 5, pending: [] }, 3)).toBe(0);
  });

  it('장부는 one key에 저장되고, 저장소가 없으면 빈 장부예요', () => {
    const storage = createStorage();
    addPendingReward('reward-3', storage, '2026-12-14');
    expect(storage.values.has(REWARD_STORAGE_KEY)).toBe(true);
    expect(readRewardLedger(null, '2026-12-14')).toEqual({ date: '2026-12-14', granted: 0, pending: [] });
  });

  it('요청 ID는 reward- 접두사로 만들어요', () => {
    const id = createRewardId();
    expect(id.startsWith('reward-')).toBe(true);
    expect(id.length).toBeGreaterThan(10);
    expect(createRewardId()).not.toBe(id);
  });
});
