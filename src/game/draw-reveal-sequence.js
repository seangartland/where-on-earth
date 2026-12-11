export function startDrawRevealSequence({ calculateScore, frame, showTruth, showScore }) {
  const score = calculateScore();
  frame(() => showTruth(() => showScore(score)));
}

let activeSequence = null;

// This contains no camera knowledge, so its interruption semantics can be
// tested without a browser. Arrival callbacks are supplied by the camera.
export function createAntipodalRevealSequence({ frameCap, plan, onTargetArrival, setTimer = setTimeout, clearTimer = clearTimeout, eventTarget = globalThis.document }) {
  let timer = null;
  let cancelled = false;
  let arrived = false;
  const deliverArrival = () => { if (!arrived) { arrived = true; onTargetArrival(); } };
  // A user touch cancels the camera journey, never the round itself: if it
  // lands before camera arrival (when truth, score and the save hang off
  // onTargetArrival, and a canvas drag also nulls revealView so arrival
  // would never fire), deliver that callback at once. Programmatic cancels
  // (clearReveal, a superseding sequence) deliver nothing, as before.
  const cancel = (fromUser = false) => {
    if (cancelled) return;
    cancelled = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
    eventTarget?.removeEventListener?.('pointerdown', onUserInput, true);
    eventTarget?.removeEventListener?.('wheel', onUserInput, true);
    eventTarget?.removeEventListener?.('click', onUserInput, true);
    if (activeSequence === cancel) activeSequence = null;
    if (fromUser) deliverArrival();
  };
  const onUserInput = () => cancel(true);
  const wait = (ms, next) => { timer = setTimer(() => { timer = null; if (!cancelled) next(); }, ms); };
  const start = () => {
    cancelDrawRevealSequence();
    activeSequence = cancel;
    eventTarget?.addEventListener?.('pointerdown', onUserInput, true);
    eventTarget?.addEventListener?.('wheel', onUserInput, true);
    eventTarget?.addEventListener?.('click', onUserInput, true);
    frameCap(plan.targetCap, () => {
      if (cancelled) return;
      deliverArrival();
      wait(1200, () => frameCap(plan.wideCap, () => {
        if (!cancelled) wait(120, () => frameCap(plan.drawingCap, () => cancel()));
      }));
    });
  };
  return { start, cancel };
}

export function cancelDrawRevealSequence() { activeSequence?.(); }
