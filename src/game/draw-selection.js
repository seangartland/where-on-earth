function similar(a, b) {
  const areaRatio = Math.min(a.areaKm2, b.areaKm2) / Math.max(a.areaKm2, b.areaKm2);
  const capRatio = Math.min(a.boundingCap.radiusDeg, b.boundingCap.radiusDeg) / Math.max(a.boundingCap.radiusDeg, b.boundingCap.radiusDeg);
  return areaRatio > 0.92 && capRatio > 0.94;
}

export function selectDrawTargets(targets, random = Math.random) {
  const shuffled = targets
    .filter((target) => target.eligible && target.boundingCap)
    .sort(() => random() - 0.5);
  const selected = [];
  const addFrom = (source, limit) => {
    for (const target of shuffled) {
      if (selected.length >= limit) break;
      if (target.source !== source || selected.includes(target)) continue;
      if (target.country && selected.some((x) => x.country === target.country)) continue;
      if (selected.some((x) => similar(x, target))) continue;
      selected.push(target);
    }
  };
  addFrom('country', 3); addFrom('state', 4); addFrom('extent', 5);
  for (const target of shuffled) {
    if (selected.length >= 5) break;
    if (selected.includes(target) || (target.country && selected.some((x) => x.country === target.country)) || selected.some((x) => similar(x, target))) continue;
    selected.push(target);
  }
  return selected;
}
