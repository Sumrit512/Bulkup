import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { PendingOrderPrompt } from '@bulkup/shared';
import { useSocket } from '../../../context/SocketContext';
import { orderPromptApi } from '../../../services/api';
import { RateAppSheet } from './RateAppSheet';
import { RatePartnerSheet } from './RatePartnerSheet';

type Step = 'partner' | 'app' | null;

/**
 * Mounted once at the app root. Asks the server which popups are still waiting (GET /api/orders/pending-prompts) when the app
 * opens, returns to the foreground, or a "Completed" order card arrives live. Shows "rate your fellow customer" and then
 * "rate the app" for the first waiting order. Both are plain dismissible sheets and never block the chat: closing one counts
 * as skipping it, and the server remembers that, so nothing repeats.
 */
export const OrderPromptsGate: React.FC = () => {
  const { onMessage } = useSocket();
  const [queue, setQueue] = useState<PendingOrderPrompt[]>([]);
  const [step, setStep] = useState<Step>(null);
  const busy = useRef(false);
  const handled = useRef(new Set<string>());
  const current = queue[0] || null;

  const refresh = useCallback(async () => {
    if (busy.current) return;
    const list = (await orderPromptApi.pending()).filter((p) => !handled.current.has(p.orderId));
    setQueue((old) => {
      // never swap the order under an open popup
      if (old.length && step) return old;
      return list;
    });
    if (list.length && !step) setStep(list[0].rating ? 'partner' : list[0].app ? 'app' : null);
  }, [step]);

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refresh());
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () =>
      onMessage((m) => {
        if (m.type === 'order_status' && (m.payload as { status?: string } | undefined)?.status === 'RELEASED') {
          setTimeout(() => void refresh(), 800);
        }
      }),
    [onMessage, refresh]
  );

  const next = (afterPartner: boolean) => {
    if (!current) return;
    if (afterPartner && current.app) return setStep('app');
    handled.current.add(current.orderId);
    setQueue((q) => q.slice(1));
    setStep(null);
    setTimeout(() => void refresh(), 400);
  };

  if (!current || !step) return null;
  const version = Constants.expoConfig?.version || '';
  return (
    <>
      <RatePartnerSheet
        visible={step === 'partner'}
        prompt={current}
        onSubmit={async (stars, comment, tags) => {
          const err = await orderPromptApi.rate(current.pairRequestId, stars, comment, tags);
          if (!err) next(true);
          return err;
        }}
        onSkip={() => {
          void orderPromptApi.skipRating(current.pairRequestId);
          next(true);
        }}
      />
      <RateAppSheet
        visible={step === 'app'}
        orderKey={current.orderId}
        onSubmit={async (stars, comment) => {
          const err = await orderPromptApi.rateApp(current.pairRequestId, stars, comment, version);
          if (!err) next(false);
          return err;
        }}
        onLater={() => {
          void orderPromptApi.skipApp(current.pairRequestId);
          next(false);
        }}
      />
    </>
  );
};
