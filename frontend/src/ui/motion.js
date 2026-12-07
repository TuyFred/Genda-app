/** Shared motion tokens — keep interactions near 60 FPS. */
export const Motion = {
  fast: 160,
  normal: 240,
  slow: 360,
  screen: 280,
  marker: 420,
};

export const EasingCurve = {
  /** Soft deceleration for cards / screens */
  out: [0.22, 1, 0.36, 1],
  /** Snappy press feedback */
  press: [0.2, 0.8, 0.2, 1],
  /** Spring-ish settle for markers / accepts */
  settle: [0.34, 1.2, 0.64, 1],
};
