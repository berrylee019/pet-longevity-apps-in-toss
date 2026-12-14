import { describe, expect, it } from 'vitest';
import {
  AD_GROUP_IDS,
  BANNER_SLOT_HEIGHT,
  INTERSTITIAL_COOLDOWN_MS,
  isRewardedAdConfigured,
  isRewardedAdTestBuild,
  isTestAdGroupId,
  REWARD_DAILY_LIMIT,
  resolveAdGroupIds,
} from '../src/config/ads';

/** 앱인토스 테스트 광고 그룹 ID (출시 번들에는 절대 들어가지 않아요) */
const TEST_REWARDED_AD_GROUP_ID = 'ait-ad-test-rewarded-id';

describe('인앱 광고 그룹 ID', () => {
  it('콘솔에서 발급받은 실제(live) ID를 기본값으로 써요', () => {
    expect(AD_GROUP_IDS.banner).toBe('ait.v2.live.a6b15f02348d46fd');
    expect(AD_GROUP_IDS.interstitial).toBe('ait.v2.live.5b7e9f15c0634bea');
    expect(AD_GROUP_IDS.rewarded).toBe('ait.v2.live.dab73ac05fc34658');
  });

  it('출시 번들에 테스트 ID(ait-ad-test-*)가 남지 않아요', () => {
    expect(isTestAdGroupId(AD_GROUP_IDS.banner)).toBe(false);
    expect(isTestAdGroupId(AD_GROUP_IDS.interstitial)).toBe(false);
    expect(isTestAdGroupId(AD_GROUP_IDS.rewarded)).toBe(false);
  });

  it('리워드 광고 그룹 ID도 콘솔 발급 live ID를 기본값으로 써요', () => {
    const defaults = resolveAdGroupIds({});
    expect(defaults.rewarded).toBe('ait.v2.live.dab73ac05fc34658');
    expect(isRewardedAdConfigured(defaults)).toBe(true);
    expect(isRewardedAdTestBuild(defaults)).toBe(false);
  });

  it('리워드 광고 그룹 ID는 환경변수로 덮어쓸 수 있어요', () => {
    const withLive = resolveAdGroupIds({ VITE_TOSS_REWARDED_AD_GROUP_ID: 'ait.v2.live.reward1234' });
    expect(withLive.rewarded).toBe('ait.v2.live.reward1234');
    expect(isRewardedAdConfigured(withLive)).toBe(true);
    expect(isRewardedAdTestBuild(withLive)).toBe(false);
  });

  it('테스트용 리워드 ID로 빌드했는지 구분해요 (QR 테스트 번들)', () => {
    const testBuild = resolveAdGroupIds({ VITE_TOSS_REWARDED_AD_GROUP_ID: TEST_REWARDED_AD_GROUP_ID });
    expect(testBuild.rewarded).toBe('ait-ad-test-rewarded-id');
    expect(isRewardedAdTestBuild(testBuild)).toBe(true);
  });

  it('빈 문자열 환경변수는 무시하고 기본값을 써요', () => {
    const ids = resolveAdGroupIds({
      VITE_TOSS_BANNER_AD_GROUP_ID: '   ',
      VITE_TOSS_INTERSTITIAL_AD_GROUP_ID: '',
      VITE_TOSS_REWARDED_AD_GROUP_ID: '  ',
    });
    expect(ids.banner).toBe('ait.v2.live.a6b15f02348d46fd');
    expect(ids.interstitial).toBe('ait.v2.live.5b7e9f15c0634bea');
    expect(ids.rewarded).toBe('ait.v2.live.dab73ac05fc34658');
  });

  it('전면 광고 쿨다운은 3분, 배너 높이는 102px, 하루 보상은 3회예요', () => {
    expect(INTERSTITIAL_COOLDOWN_MS).toBe(3 * 60 * 1000);
    expect(BANNER_SLOT_HEIGHT).toBe(102);
    expect(REWARD_DAILY_LIMIT).toBe(3);
  });
});
