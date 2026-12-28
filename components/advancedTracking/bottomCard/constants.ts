/** Shared height for footer action rows, so swapping row content never resizes the player grid. */
const FOOTER_ACTION_HEIGHT = 62;
/** Short screens give the footer's height to the player grid instead. */
const COMPACT_FOOTER_ACTION_HEIGHT = 48;

/** Around the footer action row. The bottom scales with the size class. */
export const FOOTER_PADDING = { top: 12, horizontal: 12, bottom: 20 };

export function getFooterActionHeight(isCompactHeight: boolean): number {
  return isCompactHeight ? COMPACT_FOOTER_ACTION_HEIGHT : FOOTER_ACTION_HEIGHT;
}

/** One phrasing for every "nobody holds the disc yet" prompt (point start and mid-point pickup). */
export const PICKUP_PROMPT_TEXT = 'TAP WHO HAS THE DISC';
