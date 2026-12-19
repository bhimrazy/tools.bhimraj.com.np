/**
 * The size-limit slider's stops: round KB figures from 10 KB to 1 MB, spaced about evenly on a log
 * scale, so one step is a similar change at 20 KB and at 500 KB. The KB field takes any other value.
 */
export const KB_STOPS = [
  10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300, 400,
  500, 600, 700, 800, 900, 1000,
] as const;

/** The stop nearest to `kb` on the log scale; out-of-range values sit at the ends. */
export function toStopIndex(kb: number): number {
  if (!(kb > 0)) return KB_STOPS.indexOf(100);
  let best = 0;
  for (let i = 1; i < KB_STOPS.length; i++)
    if (
      Math.abs(Math.log(KB_STOPS[i]! / kb)) <
      Math.abs(Math.log(KB_STOPS[best]! / kb))
    )
      best = i;
  return best;
}

/** "50 KB", "1 MB". */
export const formatKbLabel = (kb: number) =>
  kb >= 1000 ? `${kb / 1000} MB` : `${kb} KB`;
