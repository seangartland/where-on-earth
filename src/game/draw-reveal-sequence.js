export function startDrawRevealSequence({ calculateScore, frame, showTruth, showScore }) {
  const score = calculateScore();
  frame(() => showTruth(() => showScore(score)));
}
