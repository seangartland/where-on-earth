import { EXTENT_POSTCARDS_ENABLED } from '../core/config.js';

let manifest = {};

export function setExtentPostcards(data) {
  manifest = data?.cards || {};
}

export function extentPostcardFor(item) {
  if (!EXTENT_POSTCARDS_ENABLED || item?.kind !== 'extent' || item?.extentType !== 'polygon') return null;
  return manifest[item.id] || null;
}
