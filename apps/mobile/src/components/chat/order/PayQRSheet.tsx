import React, { useEffect } from 'react';
import { ChatSheet } from '../ChatSheet';
import { useOrderCtx } from './OrderContext';
import { KeyboardSheetBody } from './KeyboardSheetBody';
import { PayActions, PayBody, usePayFlow } from './PayPanel';

/**
 * Guest: pay your share into the CartPool wallet. The same panel is shown inside the payment card in the chat; this sheet is
 * the "Pay now" shortcut from the order bar, with the buttons pinned under the QR.
 */
export const PayQRSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { order, closeSheet } = useOrderCtx();
  const flow = usePayFlow(visible);
  const status = order?.status;

  // Paid (or anything past "waiting for payment"): close.
  useEffect(() => {
    if (visible && status && status !== 'ACCEPTED') closeSheet();
  }, [visible, status, closeSheet]);

  return (
    <ChatSheet visible={visible} title="Pay to confirm your order" onClose={closeSheet} keyboardManaged>
      <KeyboardSheetBody footer={<PayActions flow={flow} />}>
        <PayBody flow={flow} qrSize={200} />
      </KeyboardSheetBody>
    </ChatSheet>
  );
};
