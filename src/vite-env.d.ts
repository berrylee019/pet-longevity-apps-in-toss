/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 앱인토스 배너 광고 그룹 ID (없으면 콘솔 발급 live ID 사용) */
  readonly VITE_TOSS_BANNER_AD_GROUP_ID?: string;
  /** 앱인토스 전면형 광고 그룹 ID (없으면 콘솔 발급 live ID 사용) */
  readonly VITE_TOSS_INTERSTITIAL_AD_GROUP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
