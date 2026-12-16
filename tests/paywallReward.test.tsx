// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { PaywallSheet, type PaywallRewardProps } from '../src/components/PaywallSheet';

/**
 * 페이월의 광고 보상 카드 테스트
 *
 * 앱인토스 심사에서 중요하게 보는 것 두 가지를 지켜요.
 * 1) 광고를 누르기 전에 "무엇을 받는지"와 "[광고 안내]"를 먼저 보여 줘요. (허위·깜짝 보상 금지)
 * 2) 결제 없이 닫을 때 나갈 수 있는 전면 광고 안내는 닫기 버튼 바로 위에 남아 있어요.
 */
const baseReward: PaywallRewardProps = {
  visible: true,
  available: true,
  remaining: 3,
  busy: false,
  notice: null,
  onClaim: () => {},
};

let container: HTMLDivElement;
let root: Root;

function render(reward: PaywallRewardProps) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  flushSync(() =>
    root.render(
      <PaywallSheet open busySku={null} notice={null} onClose={() => {}} onSelect={() => {}} reward={reward} />,
    ),
  );
  return container;
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes(text));
}

afterEach(() => {
  if (root) flushSync(() => root.unmount());
  container?.remove();
});

describe('페이월 광고 보상 카드', () => {
  it('보상 내용을 광고 버튼 앞에서 먼저 알려 줘요', () => {
    render(baseReward);

    const card = container.querySelector('.reward-card');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('광고 안내');
    expect(card!.textContent).toContain('광고 보고 무료 상담 1회 더 받기');
    expect(card!.textContent).toContain('짧은 광고를 끝까지 보면 상담 1회가 추가돼요.');
    expect(card!.textContent).toContain('오늘 3회 가능');

    const button = findButton('광고 보고 1회 받기');
    expect(button).toBeTruthy();
    expect(button!.disabled).toBe(false);

    // 안내 문구는 버튼보다 앞(위)에 있어야 해요.
    const description = card!.querySelector('.reward-desc')!;
    expect(description.compareDocumentPosition(button!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('광고를 띄울 수 없으면(1005 광고 제한) 카드 자체를 숨겨요', () => {
    render({ ...baseReward, available: false });

    // 누를 수 없는 회색 버튼을 남기지 않고 카드를 통째로 숨겨요.
    expect(container.querySelector('.reward-card')).toBeNull();
    expect(findButton('광고 보고 1회 받기')).toBeUndefined();

    // 충전 상품과 전면 광고 사전 안내는 그대로 남아요.
    expect(container.textContent).toContain('5회 이용권');
    expect(container.querySelector('.sheet-ad-notice')?.textContent).toContain(
      '결제 없이 닫으면 짧은 광고가 표시될 수 있어요.',
    );
  });

  it('광고 확인 중에는 진행 문구를 보여 주고 다시 누를 수 없어요', () => {
    render({ ...baseReward, busy: true });
    const button = findButton('광고 확인 중');
    expect(button!.disabled).toBe(true);
  });

  it('닫음·확인 중 안내는 카드 안에 보여 줘요', () => {
    render({ ...baseReward, notice: '광고를 끝까지 봐야 보상을 받을 수 있어요.' });
    expect(container.querySelector('.reward-notice')?.textContent).toContain('끝까지 봐야');
  });

  it('보상 카드가 없어도 전면 광고 안내는 닫기 버튼 위에 남아 있어요', () => {
    render({ ...baseReward, visible: false });
    expect(container.querySelector('.reward-card')).toBeNull();

    const adNotice = container.querySelector('.sheet-ad-notice');
    expect(adNotice?.textContent).toContain('결제 없이 닫으면 짧은 광고가 표시될 수 있어요.');

    const closeButton = findButton('닫기')!;
    expect(adNotice!.compareDocumentPosition(closeButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('보상 버튼을 누르면 보상 요청 콜백이 불려요', () => {
    const onClaim = vi.fn();
    render({ ...baseReward, onClaim });

    flushSync(() => {
      findButton('광고 보고 1회 받기')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onClaim).toHaveBeenCalledTimes(1);
  });
});
