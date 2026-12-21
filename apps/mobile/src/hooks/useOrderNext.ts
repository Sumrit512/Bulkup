import { useCallback } from 'react';
import { Alert } from 'react-native';
import type { OrderNextActionKey } from '@bulkup/shared';
import { useOrderCtx } from '../components/chat/order/OrderContext';

/** Runs the "next action" button of the order bar or a status card: opens the right sheet, or confirms a one-tap step. */
export function useRunOrderNext() {
  const { actions, openSheet } = useOrderCtx();
  return useCallback(
    (key: OrderNextActionKey) => {
      const confirm = (title: string, message: string, run: () => Promise<string | null>) =>
        Alert.alert(title, message, [
          { text: 'Not yet', style: 'cancel' },
          {
            text: 'Yes',
            onPress: () => {
              void run().then((err) => err && Alert.alert('Could not update', err));
            },
          },
        ]);
      switch (key) {
        // The host choice is a card in the chat now. These two only start or confirm it.
        case 'choose_host':
          return void actions.start();
        case 'accept_host':
          return void actions.acceptHost();
        case 'send_items':
          return openSheet('items');
        case 'send_quote':
        case 'respond_quote':
          return openSheet('quote');
        case 'pay':
          return openSheet('pay');
        case 'place_order':
          return confirm('Order placed?', 'Only confirm after you really placed the order on the delivery app.', actions.markPlaced);
        case 'confirm_received':
          return confirm('Got your items?', 'Confirm only when the items reached you. Once both of you confirm, the payment is released.', actions.markReceived);
      }
    },
    [actions, openSheet]
  );
}
