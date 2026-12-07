export function isRoundInProgress(mode) {
  return ['guess', 'reveal', 'draw', 'draw-reveal'].includes(mode);
}

export function createUpdateWatch({ build, fetchVersion, getMode, storage, reload }) {
  let pendingBuild = null;

  function reloadOnce(nextBuild) {
    const key = `woe-update-reloaded-${nextBuild}`;
    try {
      if (storage.getItem(key)) return false;
      storage.setItem(key, '1');
    } catch {}
    reload();
    return true;
  }

  function consider(nextBuild) {
    if (!nextBuild || nextBuild === build) return false;
    if (isRoundInProgress(getMode())) {
      pendingBuild = nextBuild;
      return false;
    }
    return reloadOnce(nextBuild);
  }

  return {
    async check() {
      try {
        const version = await fetchVersion();
        return consider(version && version.build);
      } catch {
        return false;
      }
    },
    onModeChange() {
      if (!pendingBuild || isRoundInProgress(getMode())) return false;
      const nextBuild = pendingBuild;
      pendingBuild = null;
      return reloadOnce(nextBuild);
    },
  };
}
