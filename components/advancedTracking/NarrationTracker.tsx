import { StyleSheet, View } from 'react-native';

import { NarrationNothingHeard } from '@/components/advancedTracking/NarrationNothingHeard';
import { NarrationPossession } from '@/components/advancedTracking/NarrationPossession';
import { NarrationStatus } from '@/components/advancedTracking/NarrationStatus';
import { NarrationWaiting } from '@/components/advancedTracking/NarrationWaiting';
import { TapTracker } from '@/components/advancedTracking/TapTracker';
import { ThemedView } from '@/components/ThemedView';
import { useLiveRosterParticipants } from '@/hooks/advancedTracking/useLiveRosterParticipants';
import { useTrackerSession } from '@/hooks/advancedTracking/useTrackerSession';
import { useUnreadNarrations } from '@/hooks/advancedTracking/useUnreadNarrations';
import { getActiveLineIds } from '@/lib/advancedTracking/lineup';
import {
  getNarrationReading,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

/**
 * Only our own possessions are narrated; the opponent's plays and every break are tapped. Until a
 * recording is read, or the user taps how our possession ended, the live game does not show what
 * happened in it, so its own screens take over.
 */
export function NarrationTracker() {
  const session = useTrackerSession(null);
  const participants = useLiveRosterParticipants(session?.game.participants ?? []);
  const { current: unreadNarration } = useUnreadNarrations(session?.game);
  const { readings } = useTrackedPendingNarrationsStore();
  if (session == null || session.point == null) return <TapTracker />;

  const { game, point } = session;
  const activeIds = getActiveLineIds(point, game.focusSideId);
  const activePlayers = participants.filter((participant) => activeIds.includes(participant.id));

  if (unreadNarration != null) {
    if (getNarrationReading(readings, unreadNarration.id).phase === 'nothing-heard') {
      return (
        <NarrationNothingHeard
          game={game}
          activePlayers={activePlayers}
          narration={unreadNarration}
        />
      );
    }
    return (
      <NarrationWaiting game={game} activePlayers={activePlayers} narration={unreadNarration} />
    );
  }

  const isOurPossession = session.isPlayLive && !session.oppHasDisc;
  if (isOurPossession) {
    return <NarrationPossession session={session} point={point} activePlayers={activePlayers} />;
  }

  return (
    <ThemedView style={styles.container}>
      <View style={styles.status}>
        <NarrationStatus game={game} />
      </View>
      <TapTracker />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  status: {
    paddingTop: 4,
    paddingHorizontal: 12,
  },
});
