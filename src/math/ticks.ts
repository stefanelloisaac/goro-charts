/**
 * @file Axis ticks: 1/2/5×10ⁿ spacing for numbers, calendar steps for time.
 * Month/year ticks walk UTC `Date` boundaries because their length varies.
 */

function niceRange(min: number, max: number): number {
  const r = max - min;
  return r === 0 ? 1 : r;
}

function niceSpacing(range: number, maxTicks: number): number {
  const exp = Math.floor(Math.log10(range / maxTicks));
  const frac = range / maxTicks / Math.pow(10, exp);
  let nice: number;
  if (frac <= 1.5) nice = 1;
  else if (frac <= 3.5) nice = 2;
  else if (frac <= 7.5) nice = 5;
  else nice = 10;
  return nice * Math.pow(10, exp);
}

export function generateTicks(min: number, max: number, maxTicks: number): number[] {
  const spacing = niceSpacing(niceRange(min, max), maxTicks);
  const start = Math.ceil(min / spacing) * spacing;
  const end = Math.floor(max / spacing) * spacing;
  const ticks: number[] = [];
  for (let v = start; v <= end + spacing * 0.5; v += spacing) {
    ticks.push(v);
  }
  return ticks;
}

export type TimeTickUnit = 'ms' | 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

const MS_TIERS: { unit: TimeTickUnit; steps: number[]; msPerStep: number }[] = [
  { unit: 'ms', steps: [1, 2, 5, 10, 20, 50, 100, 200, 500], msPerStep: 1 },
  { unit: 'second', steps: [1, 2, 5, 10, 15, 30], msPerStep: 1000 },
  { unit: 'minute', steps: [1, 2, 5, 10, 15, 30], msPerStep: 60_000 },
  { unit: 'hour', steps: [1, 2, 3, 6, 12], msPerStep: 3_600_000 },
  { unit: 'day', steps: [1, 2, 3, 7], msPerStep: 86_400_000 }, // step 7 reports as 'week'
];

/** Average lengths, only used to pick a step — never to place a tick. */
const APPROX_MONTH_MS = 2_629_746_000;
const APPROX_YEAR_MS = 31_556_952_000;

const MONTH_STEPS = [1, 2, 3, 6];
const YEAR_STEPS = [1, 2, 5, 10, 25, 50, 100];

const MAX_TIME_TICKS = 10_000;

function fixedStepTicks(min: number, max: number, stepMs: number): number[] {
  const start = Math.ceil(min / stepMs) * stepMs;
  const end = Math.floor(max / stepMs) * stepMs;
  const ticks: number[] = [];
  for (let v = start, i = 0; v <= end + stepMs * 0.5 && i < MAX_TIME_TICKS; v += stepMs, i++) {
    ticks.push(v);
  }
  return ticks;
}

/** Aligned to multiples of `stepMonths` from Jan 1970, so step 3 lands on Jan/Apr/Jul/Oct. */
function monthTicks(min: number, max: number, stepMonths: number): number[] {
  const minD = new Date(min);
  let totalMonths = Math.ceil((minD.getUTCFullYear() * 12 + minD.getUTCMonth()) / stepMonths) * stepMonths;
  const values: number[] = [];
  for (let i = 0; i < MAX_TIME_TICKS; i++, totalMonths += stepMonths) {
    const y = Math.floor(totalMonths / 12);
    const m = totalMonths % 12;
    const t = Date.UTC(y, m, 1);
    if (t > max) break;
    if (t >= min) values.push(t);
  }
  return values;
}

function yearTicks(min: number, max: number, stepYears: number): number[] {
  const minY = new Date(min).getUTCFullYear();
  const startY = Math.ceil(minY / stepYears) * stepYears;
  const values: number[] = [];
  for (let i = 0; i < MAX_TIME_TICKS; i++) {
    const t = Date.UTC(startY + i * stepYears, 0, 1);
    if (t > max) break;
    if (t >= min) values.push(t);
  }
  return values;
}

export function generateTimeTicks(
  min: number,
  max: number,
  maxTicks: number,
): { values: number[]; unit: TimeTickUnit } {
  if (!(max > min)) {
    return { values: [min], unit: 'second' };
  }

  const targetStep = (max - min) / Math.max(1, maxTicks);

  for (const tier of MS_TIERS) {
    for (const step of tier.steps) {
      const stepMs = step * tier.msPerStep;
      if (stepMs >= targetStep) {
        const unit: TimeTickUnit = tier.unit === 'day' && step === 7 ? 'week' : tier.unit;
        return { values: fixedStepTicks(min, max, stepMs), unit };
      }
    }
  }

  for (const step of MONTH_STEPS) {
    if (step * APPROX_MONTH_MS >= targetStep) {
      return { values: monthTicks(min, max, step), unit: step === 3 ? 'quarter' : 'month' };
    }
  }

  for (const step of YEAR_STEPS) {
    if (step * APPROX_YEAR_MS >= targetStep) {
      return { values: yearTicks(min, max, step), unit: 'year' };
    }
  }

  return { values: yearTicks(min, max, YEAR_STEPS[YEAR_STEPS.length - 1]), unit: 'year' };
}
