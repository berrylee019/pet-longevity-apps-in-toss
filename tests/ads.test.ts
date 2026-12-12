import { describe, expect, it } from 'vitest';
import { AD_GROUP_IDS, BANNER_SLOT_HEIGHT, INTERSTITIAL_COOLDOWN_MS } from '../src/config/ads';

describe('인앱 광고 그룹 ID', () => {
  it('콘솔에서 발급받은 실제(live) ID를 기본값으로 써요', () => {
    expect(AD_GROUP_IDS.banner).toBe('ait.v2.live.a6b15f02348d46fd');
    expect(AD_GROUP_IDS.interstitial).toBe('ait.v2.live.5b7e9f15c0634bea');
  });

  it('출시 번들에 테스트 ID(ait-ad-test-*)가 남지 않아요', () => {
    expect(AD_GROUP_IDS.banner.includes('ait-ad-test')).toBe(false);
    expect(AD_GROUP_IDS.interstitial.includes('ait-ad-test')).toBe(false);
  });

  it('전면 광고 쿨다운은 3분, 배너 높이는 102px이에요', () => {
    expect(INTERSTITIAL_COOLDOWN_MS).toBe(3 * 60 * 1000);
    expect(BANNER_SLOT_HEIGHT).toBe(102);
  });
});
