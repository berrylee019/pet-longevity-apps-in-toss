import { useCallback, useEffect, useRef, useState } from 'react';
import { IAP } from '@apps-in-toss/web-framework';
import { findProductBySku, type CreditProduct } from '../config/products';
import { verifyOrder } from '../utils/verifyClient';

/** 결제창이 끝내 닫히지 않아도 화면이 잠기지 않도록 두는 안전장치 */
const PURCHASE_TIMEOUT_MS = 3 * 60 * 1000;
/** 결제는 끝났는데 서버 확인이 늦을 때 다시 물어보는 간격 */
const PENDING_RETRY_DELAY_MS = 12 * 1000;
const PENDING_RETRY_COUNT = 5;

interface PendingGrant {
  orderId: string;
  sku: string;
}

interface UseCreditPurchaseOptions {
  deviceId: string;
  /** 크레딧이 실제로 충전됐을 때(앱 화면을 새로 고쳐야 할 때) 호출돼요. */
  onGranted: (product?: CreditProduct) => void;
}

export interface UseCreditPurchaseResult {
  /** 결제창을 띄우는 중인 SKU */
  busySku: string | null;
  /** 결제 화면·페이월에 보여 줄 안내 문구 */
  notice: string | null;
  clearNotice: () => void;
  purchase: (product: CreditProduct) => void;
  /** 이 기기에서 인앱결제를 쓸 수 있는지 */
  iapSupported: boolean;
}

function isUserCanceled(error: unknown): boolean {
  try {
    const text = typeof error === 'string' ? error : JSON.stringify(error);
    return /cancel/i.test(text);
  } catch {
    return false;
  }
}

function isIapSupported(): boolean {
  try {
    return IAP.createOneTimePurchaseOrder.isSupported();
  } catch {
    return false;
  }
}

/**
 * 크레딧 충전(인앱결제) 흐름을 관리하는 훅이에요.
 *
 * 1) `IAP.createOneTimePurchaseOrder`로 토스 결제창을 열고
 * 2) `processProductGrant`에서 검증 서버 `/verify-order`로 지급을 확인한 뒤
 * 3) 성공하면 화면(iframe)을 새로 고쳐 충전된 크레딧이 바로 보이게 해요.
 *
 * 결제는 끝났는데 서버 확인이 늦거나 네트워크가 끊기면 grant는 false로 돌려주고
 * 주문은 "미지급" 상태로 남겨 두었다가, 잠시 뒤 재확인(`getPendingOrders` 포함)으로 마무리해요.
 * → 결제가 사라지지도, 앱이 멈추지도 않아요.
 */
export function useCreditPurchase({ deviceId, onGranted }: UseCreditPurchaseOptions): UseCreditPurchaseResult {
  const [busySku, setBusySku] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingGrant, setPendingGrant] = useState<PendingGrant | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const safetyTimerRef = useRef<number | undefined>(undefined);
  const busyRef = useRef(false);
  const reconciledRef = useRef(false);

  const releaseFlow = useCallback(() => {
    if (safetyTimerRef.current !== undefined) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = undefined;
    }
    if (cleanupRef.current) {
      try {
        cleanupRef.current();
      } catch {
        // 정리 중 오류는 무시
      }
      cleanupRef.current = null;
    }
    busyRef.current = false;
  }, []);

  useEffect(() => releaseFlow, [releaseFlow]);

  /** 크레딧 지급 완료 처리: 주문 마감(completeProductGrant) 후 화면을 새로 고쳐요. */
  const finishGrant = useCallback(
    async (orderId: string, sku: string) => {
      try {
        if (IAP.completeProductGrant.isSupported()) {
          await IAP.completeProductGrant({ params: { orderId } });
        }
      } catch (error) {
        console.warn('[iap] 주문 지급 완료 표시를 남기지 못했어요.', error);
      }
      const product = findProductBySku(sku);
      setNotice(product ? `${product.title}이 충전됐어요.` : '크레딧이 충전됐어요.');
      onGranted(product);
    },
    [onGranted],
  );

  const purchase = useCallback(
    (product: CreditProduct) => {
      if (busyRef.current) return;

      if (!isIapSupported()) {
        setNotice('지금은 인앱결제를 쓸 수 없어요. 토스 앱을 최신 버전으로 업데이트한 뒤 다시 시도해 주세요.');
        return;
      }

      setNotice(null);
      busyRef.current = true;
      setBusySku(product.sku);

      const flow = { granted: false, settled: false };

      safetyTimerRef.current = window.setTimeout(() => {
        if (flow.settled) return;
        flow.settled = true;
        releaseFlow();
        setBusySku(null);
        setNotice('결제 화면을 닫았어요. 결제가 끝났다면 잠시 뒤 자동으로 반영돼요.');
      }, PURCHASE_TIMEOUT_MS);

      try {
        const cleanup = IAP.createOneTimePurchaseOrder({
          options: {
            sku: product.sku,
            processProductGrant: async ({ orderId }) => {
              const outcome = await verifyOrder({ orderId, sku: product.sku, deviceId });
              if (outcome.granted) {
                flow.granted = true;
                return true;
              }
              // 서버 확인이 늦거나 실패: 주문은 미지급으로 남기고 잠시 뒤 다시 확인해요.
              setPendingGrant({ orderId, sku: product.sku });
              return false;
            },
          },
          onEvent: (event) => {
            if (flow.settled) return;
            flow.settled = true;
            releaseFlow();
            setBusySku(null);

            if (event.type === 'success') {
              if (flow.granted) {
                const granted = findProductBySku(product.sku);
                setNotice(granted ? `${granted.title}이 충전됐어요.` : '크레딧이 충전됐어요.');
                onGranted(granted);
              } else {
                setNotice('결제는 완료됐어요. 충전 확인이 조금 늦어지고 있어 잠시 뒤 자동으로 반영돼요.');
              }
            }
          },
          onError: (error) => {
            if (flow.settled) return;
            flow.settled = true;
            releaseFlow();
            setBusySku(null);
            console.warn('[iap] 결제 흐름이 끝나지 않았어요.', error);
            setNotice(
              isUserCanceled(error)
                ? '결제를 취소했어요.'
                : '결제를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.',
            );
          },
        });
        cleanupRef.current = cleanup;
      } catch (error) {
        flow.settled = true;
        releaseFlow();
        setBusySku(null);
        console.warn('[iap] 결제창을 열지 못했어요.', error);
        setNotice('결제창을 열지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      }
    },
    [deviceId, onGranted, releaseFlow],
  );

  // 결제는 끝났는데 지급 확인이 늦어진 주문을 잠시 뒤 다시 확인해요.
  useEffect(() => {
    if (!pendingGrant) return;

    let cancelled = false;
    let attempt = 0;
    let timer: number | undefined;

    const tick = async () => {
      attempt += 1;
      const outcome = await verifyOrder({ orderId: pendingGrant.orderId, sku: pendingGrant.sku, deviceId });
      if (cancelled) return;

      if (outcome.granted) {
        setPendingGrant(null);
        await finishGrant(pendingGrant.orderId, pendingGrant.sku);
        return;
      }

      if (attempt < PENDING_RETRY_COUNT) {
        timer = window.setTimeout(() => void tick(), PENDING_RETRY_DELAY_MS);
      } else {
        setPendingGrant(null);
        setNotice('결제는 완료됐지만 충전 확인이 늦어지고 있어요. 앱을 다시 열면 자동으로 확인해요.');
      }
    };

    timer = window.setTimeout(() => void tick(), PENDING_RETRY_DELAY_MS);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [pendingGrant, deviceId, finishGrant]);

  // 앱을 다시 열었을 때: 이전에 지급되지 못한 주문(미지급)을 확인해서 마무리해요.
  useEffect(() => {
    if (reconciledRef.current) return;
    reconciledRef.current = true;

    const run = async () => {
      try {
        if (!IAP.getPendingOrders.isSupported()) return;
      } catch {
        return;
      }

      try {
        const result = await IAP.getPendingOrders();
        const orders = result?.orders ?? [];
        let grantedAny = false;
        let grantedProduct: CreditProduct | undefined;

        for (const order of orders.slice(0, 5)) {
          const outcome = await verifyOrder({ orderId: order.orderId, sku: order.sku, deviceId });
          if (!outcome.granted) continue;
          try {
            if (IAP.completeProductGrant.isSupported()) {
              await IAP.completeProductGrant({ params: { orderId: order.orderId } });
            }
          } catch (error) {
            console.warn('[iap] 미지급 주문의 지급 완료 표시를 남기지 못했어요.', error);
          }
          grantedAny = true;
          grantedProduct = findProductBySku(order.sku) ?? grantedProduct;
        }

        if (grantedAny) {
          setNotice(
            grantedProduct ? `${grantedProduct.title}이 충전됐어요.` : '크레딧이 충전됐어요.',
          );
          // 화면(iframe)을 한 번만 새로 고쳐요.
          onGranted(grantedProduct);
        }
      } catch (error) {
        console.warn('[iap] 미지급 주문을 확인하지 못했어요.', error);
      }
    };

    void run();
  }, [deviceId, onGranted]);

  const clearNotice = useCallback(() => setNotice(null), []);

  return { busySku, notice, clearNotice, purchase, iapSupported: isIapSupported() };
}
