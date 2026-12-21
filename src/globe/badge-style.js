// Badge artwork falls into two families. Pills are deliberately tinted by the
// pin colour; medallions and answers already paint their complete appearance.
export const BADGE_KIND = Object.freeze({
  PILL: 'pill',
  MEDALLION: 'medallion',
  ANSWER: 'answer',
});

export function badgeStyle(kind) {
  const square = kind === BADGE_KIND.MEDALLION || kind === BADGE_KIND.ANSWER;
  return {
    materialColor: square ? '#ffffff' : null,
    aspect: square ? 1 : 0.034 / 0.075,
    xOffset: kind === BADGE_KIND.MEDALLION ? 0 : kind === BADGE_KIND.ANSWER ? 0.047 : -0.052,
    lift: kind === BADGE_KIND.MEDALLION ? 0.018 : 0.028,
  };
}
