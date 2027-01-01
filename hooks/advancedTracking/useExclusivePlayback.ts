import { useRef } from 'react';

interface ExclusivePlayback {
  pausePlaying: () => void;
  /** Call it before a recording in the list starts playing, with a way to pause that one. */
  pauseOthers: (id: string, pause: () => void) => void;
}

/** Keeps a list of recordings to one playing at a time. */
export function useExclusivePlayback(recordings: { id: string }[]): ExclusivePlayback {
  const lastPlayed = useRef<{ id: string; pause: () => void } | null>(null);

  const pausePlaying = () => {
    // The player of a recording that left the list is closed, and can't be paused.
    const isStillListed = recordings.some(({ id }) => id === lastPlayed.current?.id);
    if (isStillListed) lastPlayed.current?.pause();
  };

  return {
    pausePlaying,
    pauseOthers: (id, pause) => {
      pausePlaying();
      lastPlayed.current = { id, pause };
    },
  };
}
