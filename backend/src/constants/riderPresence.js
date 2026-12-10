/** Shared rider presence windows — keep nearby + book + client UX in sync. */
module.exports = {
  /**
   * How long a GPS ping stays valid for passenger visibility / booking.
   * 6h fits Rwanda mobile networks where riders stay On duty without frequent GPS ticks.
   * Force-duty riders bypass this window when they still have a pin.
   */
  GPS_FRESH_MINUTES: 360,
  GPS_FRESH_MS: 360 * 60 * 1000,
};
