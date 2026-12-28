import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { NarrationDefense } from '@/components/advancedTracking/NarrationDefense';
import { NarrationPossession } from '@/components/advancedTracking/NarrationPossession';
import { NarrationSavedStatus } from '@/components/advancedTracking/NarrationSavedStatus';
import { NarrationWaiting } from '@/components/advancedTracking/NarrationWaiting';
import { TapTracker } from '@/components/advancedTracking/TapTracker';
import { ThemedView } from '@/components/ThemedView';
import { useLiveRosterParticipants } from '@/hooks/advancedTracking/useLiveRosterParticipants';
import { useTrackerSession } from '@/hooks/advancedTracking/useTrackerSession';
import { useUnreadNarration } from '@/hooks/advancedTracking/useUnreadNarration';
import { getActiveLineIds } from '@/lib/advancedTracking/lineup';

/**
 * Only our own possessions are narrated; the opponent's plays and every break are tapped. Until a
 * recording is read the live game does not show what happened in it, so its own screens take over.
 */
export function NarrationTracker() {
  const session = useTrackerSession(null);
  const participants = useLiveRosterParticipants(session?.game.participants ?? []);
  const unreadNarration = useUnreadNarration(session?.point?.id);
  const [defenseNarrationId, setDefenseNarrationId] = useState<string | null>(null);
  if (session == null || session.point == null) return <TapTracker />;

  const { game, point } = session;
  const activeIds = getActiveLineIds(point, game.focusSideId);
  const activePlayers = participants.filter((participant) => activeIds.includes(participant.id));

  if (unreadNarration != null) {
    const isTappingDefense =
      unreadNarration.id === defenseNarrationId && unreadNarration.heldPlay == null;
    if (isTappingDefense) {
      return (
        <NarrationDefense game={game} activePlayers={activePlayers} narration={unreadNarration} />
      );
    }
    return (
      <NarrationWaiting
        game={game}
        activePlayers={activePlayers}
        narration={unreadNarration}
        onDefensePress={() => setDefenseNarrationId(unreadNarration.id)}
      />
    );
  }

  const isOurPossession = session.isPlayLive && !session.oppHasDisc;
  if (isOurPossession) {
    return <NarrationPossession session={session} point={point} activePlayers={activePlayers} />;
  }

  return (
    <ThemedView style={styles.container}>
      <NarrationSavedStatus game={game} />
      <TapTracker />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
