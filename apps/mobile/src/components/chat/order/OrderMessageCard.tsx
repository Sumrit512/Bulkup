import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { CardProps, CardShell } from '../cards/CardShell';
import { OrderHostCard } from './HostCard';
import { OrderItemsCard } from './OrderItemsCard';
import { OrderModeCard } from './ModeCard';
import { OrderPaymentCard } from './OrderPaymentCard';
import { OrderStatusCard } from './OrderStatusCard';
import { QuoteCard } from './QuoteCard';
import { useOrderCtx } from './OrderContext';

/** Plain text version of any order card: used when the payload is missing or a card cannot render. */
const TextFallback: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  return (
    <CardShell message={message} mine={mine} label="ORDER">
      <Text style={{ color: colors.textPrimary, fontSize: 14 }}>{message.text || 'Order update'}</Text>
    </CardShell>
  );
};

/** A broken card must never take the chat down. */
class Safe extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[Order] card failed to render:', err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export const OrderMessageCard: React.FC<CardProps> = (props) => {
  const { active } = useOrderCtx();
  const { message } = props;
  const fallback = <TextFallback {...props} />;
  if (!active || !message.payload || typeof message.payload !== 'object') return fallback;
  let body: React.ReactNode;
  switch (message.type) {
    case 'order_host':
      body = <OrderHostCard {...props} />;
      break;
    case 'order_mode':
      body = <OrderModeCard {...props} />;
      break;
    case 'order_items':
      body = <OrderItemsCard {...props} />;
      break;
    case 'order_quote':
      body = (message.payload as any).quote ? <QuoteCard {...props} /> : fallback;
      break;
    case 'order_payment':
      body = <OrderPaymentCard {...props} />;
      break;
    case 'order_status':
      body = <OrderStatusCard {...props} />;
      break;
    default:
      body = fallback;
  }
  return <Safe fallback={fallback}>{body}</Safe>;
};
