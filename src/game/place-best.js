// One factual line for every client surface that shows a retained place best.
// Sketch components arrive from the worker already on the raw 0-1000 scale.
export function placeBestLine(best, { newBest = false } = {}) {
  if (!best || !Number.isFinite(Number(best.total))) return '';
  const headline = `Best ${Math.round(Number(best.total)).toLocaleString()}`;
  const details = best.game === 'pin'
    ? [`${Number(best.distanceKm || 0).toLocaleString()} km`]
    : ['Location', 'Shape', 'Size'].map((label) => `${label} ${Math.round(Number(best[label.toLowerCase()]) || 0).toLocaleString()}`);
  return `${newBest ? 'New best · ' : ''}${[headline, ...details].join(' · ')}`;
}
