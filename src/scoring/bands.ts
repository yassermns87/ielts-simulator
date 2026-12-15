/**
 * Raw score (out of 40) to band. These tables are indicative:
 * real thresholds vary slightly from one test version to another.
 */
type Table = [minRaw: number, band: number][];

const LISTENING: Table = [
  [39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4],
];
const READING: Table = [
  [39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4],
];

/** Band for a raw score out of 40, or null when the score is below band 4. */
export function rawToBand(section: 'listening' | 'reading', raw: number): number | null {
  const table = section === 'listening' ? LISTENING : READING;
  for (const [min, band] of table) if (raw >= min) return band;
  return null;
}

export function formatBand(band: number | null | undefined): string {
  if (band === null) return 'Below band 4';
  if (band === undefined) return '—';
  return band.toFixed(1).replace(/\.0$/, '');
}

/** Rounds to the nearest half band, .25 and .75 going up: 6.25 → 6.5, 6.75 → 7, 6.125 → 6. */
export function roundHalf(value: number): number {
  return Math.floor(value * 2 + 0.5) / 2;
}

/** Overall band: mean of the four section bands, rounded to the nearest half band. */
export function overallBand(bands: [number, number, number, number]): number {
  return roundHalf(bands.reduce((a, b) => a + b, 0) / 4);
}

/** Writing estimate: Task 2 counts twice as much as Task 1. */
export function writingBand(task1: number, task2: number): number {
  return roundHalf((task1 + 2 * task2) / 3);
}
