/**
 * Low-cost maintenance cadence for the single Cloudflare Cron Trigger.
 * Cron ticks every five minutes; expensive retention sweeps run only at 00:00 UTC.
 */
export function isDailyMaintenanceWindow(scheduledTime: number): boolean {
  if (!Number.isFinite(scheduledTime) || scheduledTime <= 0) return false;
  const scheduled = new Date(scheduledTime);
  return scheduled.getUTCHours() === 0 && scheduled.getUTCMinutes() === 0;
}
