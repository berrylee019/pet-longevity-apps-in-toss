import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스 SDK 3.x 설정 파일
 * - appName은 앱인토스 콘솔에 등록한 appName과 정확히 같아야 해요. (`pet-longevity-ai`)
 * - 브랜드명·아이콘·광고 그룹 ID는 콘솔에서 관리해요.
 */
export default defineConfig({
  appName: 'pet-longevity-ai',
  webView: {
    // 반려동물 사진을 올리는 화면(Streamlit)이 iframe 안에서 동작하므로 미디어/스크롤 설정만 맞춰 둬요.
    allowsInlineMediaPlayback: true,
    bounces: false,
    pullToRefreshEnabled: false,
    overScrollMode: 'content',
    mediaPlaybackRequiresUserAction: false,
  },
  navigationBar: {
    // 단일 화면 앱이라 뒤로가기는 두지 않고, 홈(닫기) 버튼과 제목만 노출해요.
    withBackButton: false,
    withHomeButton: true,
    withTitle: true,
    transparentBackground: false,
    theme: 'light',
  },
  permissions: [],
  webBundleDir: 'dist',
});
