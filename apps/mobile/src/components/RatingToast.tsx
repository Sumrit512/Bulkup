import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RATING_RECEIVED_EVENT, RatingReceivedEvent } from '@bulkup/shared';
import { getSocket } from '../services/socket';
import { Toast } from './chat/Toast';

/** In-app toast "Bala rated you 5 stars" while the app is open. Mounted once in App.tsx. */
export const RatingToast: React.FC = () => {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let attached: ReturnType<typeof getSocket> = null;
    const handler = (e: RatingReceivedEvent) => setMessage(`${e.raterName} rated you ${e.stars} star${e.stars === 1 ? '' : 's'}`);
    // The socket is created after login and replaced on re-login, so follow whichever instance is current.
    const attach = () => {
      const s = getSocket();
      if (s === attached) return;
      attached?.off(RATING_RECEIVED_EVENT, handler);
      attached = s;
      s?.on(RATING_RECEIVED_EVENT, handler);
    };
    attach();
    const timer = setInterval(attach, 2000);
    return () => {
      clearInterval(timer);
      attached?.off(RATING_RECEIVED_EVENT, handler);
    };
  }, []);

  if (!message) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Toast message={message} duration={3200} onHide={() => setMessage(null)} />
    </View>
  );
};
