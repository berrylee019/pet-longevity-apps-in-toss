import { useEffect, useState } from 'react';

interface StreamlitFrameProps {
  src: string;
  /** 값이 바뀌면 iframe을 새로 띄워 Streamlit 세션을 다시 시작해요. */
  reloadKey: number;
  /** 처음 화면을 그리는 동안 로딩 표시를 보여 줄지 */
  showLoading: boolean;
}

/** 앱이 느리게 뜰 때 안내와 다시 시도 버튼을 보여 주는 기준 시간 */
const SLOW_LOAD_MS = 25 * 1000;

/**
 * AI 수의사 Streamlit 앱을 그대로 담는 iframe이에요.
 *
 * - Streamlit이 세션 쿠키와 스크립트를 써야 하므로 sandbox 속성은 주지 않아요.
 * - 로딩이 오래 걸리면(무료 플랜 잠자기 상태에서 깨어나는 중 등) 안내와 새로 고침 버튼을 보여 줘요.
 */
export function StreamlitFrame({ src, reloadKey, showLoading }: StreamlitFrameProps) {
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoaded(false);
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [reloadKey, attempt]);

  return (
    <div className="frame-wrap">
      <iframe
        key={`${reloadKey}-${attempt}`}
        className="frame"
        src={src}
        title="AI 수의사 분석 화면"
        onLoad={() => setLoaded(true)}
        allow="clipboard-write; fullscreen; camera; microphone; autoplay"
        referrerPolicy="no-referrer-when-downgrade"
      />

      {showLoading && !loaded ? (
        <div className="frame-loading" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="frame-loading-text">AI 수의사를 불러오고 있어요</p>
          {slow ? (
            <>
              <p className="frame-loading-sub">잠자고 있던 앱을 깨우는 중이면 1분 정도 걸릴 수 있어요.</p>
              <button type="button" className="frame-retry" onClick={() => setAttempt((prev) => prev + 1)}>
                다시 시도
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
