import { NarrationPossession } from '@/components/advancedTracking/NarrationPossession';
import { TapTracker } from '@/components/advancedTracking/TapTracker';
import { useTrackerSession } from '@/hooks/advancedTracking/useTrackerSession';

/** Only our own possessions are narrated; the opponent's plays and every break are tapped. */
export function NarrationTracker() {
  const session = useTrackerSession(null);
  if (session == null || session.point == null) return <TapTracker />;

  const isOurPossession = session.isPlayLive && !session.oppHasDisc;
  return isOurPossession ? (
    <NarrationPossession session={session} point={session.point} />
  ) : (
    <TapTracker />
  );
}
