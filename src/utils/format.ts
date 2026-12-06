import type { UserVipPlan } from '../types/invest.ts';

/**
 * Formats Kwanza amounts accurately without improper rounding.
 * Uses dot (.) for thousands separator and comma (,) for decimals when non-integer.
 */
export function formatKz(value: number, forceDecimals = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  const roundedMicro = Math.round(safe * 10000) / 10000;
  const isWhole = Math.abs(roundedMicro - Math.round(roundedMicro)) < 0.0001;

  const fixed = isWhole && !forceDecimals
    ? Math.round(roundedMicro).toString()
    : (Math.round(roundedMicro * 100) / 100).toFixed(2);

  const [intPart, decPart] = fixed.split('.');
  const isNeg = intPart.startsWith('-');
  const digits = isNeg ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const formattedInt = isNeg ? `-${grouped}` : grouped;

  return decPart !== undefined ? `${formattedInt},${decPart} Kz` : `${formattedInt} Kz`;
}

export function formatPercent(value: number): string {
  const clamped = Math.max(0, Math.min(100, value));
  const rounded = Math.round(clamped * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.01) {
    return `${Math.round(rounded)}%`;
  }
  return `${rounded.toFixed(2).replace('.', ',')}%`;
}

export function computeClickGain(dailyGainKz: number, maxClicks = 3): number {
  return dailyGainKz / Math.max(1, maxClicks);
}

export function computePlanMetrics(plan: UserVipPlan, trustedLocalDate: string) {
  const durationDays = Math.max(1, plan.durationDays || 45);
  const activationDateMs = Date.parse(`${plan.activatedLocalDate}T00:00:00Z`);
  const currentDateMs = Date.parse(`${trustedLocalDate}T00:00:00Z`);
  const calendarDaysElapsed = Number.isFinite(activationDateMs) && Number.isFinite(currentDateMs)
    ? Math.max(0, Math.floor((currentDateMs - activationDateMs) / 86_400_000))
    : 0;

  const daysElapsed = Math.min(
    durationDays,
    Math.max(calendarDaysElapsed, plan.countedDates.length),
  );
  const daysRemaining = Math.max(0, durationDays - daysElapsed);
  const progressPercent = (daysElapsed / durationDays) * 100;

  return {
    daysElapsed,
    daysRemaining,
    progressPercent,
    isCompleted: plan.status === 'CONCLUIDO' || daysElapsed >= durationDays,
  };
}

export function formatDisplayDate(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    const [y, m, d] = isoOrDate.split('-');
    return `${d}/${m}/${y}`;
  }
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}
