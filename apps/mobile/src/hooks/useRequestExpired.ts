import { useEffect } from 'react';
import { REQUEST_EXPIRED_EVENT } from '@bulkup/shared';
import { getSocket } from '../services/socket';

/** Calls `onExpired` when the server says an unmatched request of this user ran out of time. */
export function useRequestExpired(onExpired: () => void) {
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    socket.on(REQUEST_EXPIRED_EVENT, onExpired);
    return () => {
      socket.off(REQUEST_EXPIRED_EVENT, onExpired);
    };
  }, [onExpired]);
}
