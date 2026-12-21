import React, { useEffect, useState } from 'react';
import type { ProfileStatsView } from '@bulkup/shared';
import { api } from '../../services/api';
import { ProfileStatsBlock } from './ProfileStatsBlock';
import { ReviewsList } from './ReviewsList';

/** Own profile: order history, rating summary, badges and the reviews list (next to the existing savings card). */
export const MyProfileStats: React.FC<{ active: boolean }> = ({ active }) => {
  const [stats, setStats] = useState<ProfileStatsView | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    api.getMyStats().then((s) => alive && setStats(s?.stats ?? null));
    return () => {
      alive = false;
    };
  }, [active]);
  return (
    <>
      {stats && <ProfileStatsBlock stats={stats} showSavings={false} />}
      <ReviewsList userId="me" active={active} />
    </>
  );
};
