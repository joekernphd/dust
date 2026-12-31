export function formatMoney(amount: number, symbol = '$'): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000_000_000).toFixed(2)}T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 100_000) {
    return `${sign}${symbol}${(abs / 1_000).toFixed(1)}K`;
  }
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return `${sign}${symbol}${formatted}`;
}

export function formatCount(count: number): string {
  if (count >= 10_000) {
    return `${(count / 1_000).toFixed(1)}k`;
  }
  return count.toLocaleString('en-US');
}

export function formatEta(remaining: number, ratePerSec: number): string | null {
  if (remaining <= 0 || ratePerSec <= 0) return null;
  const seconds = remaining / ratePerSec;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds < 1) return '<1s';
  const totalSec = Math.ceil(seconds);
  if (totalSec < 60) return `~${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) {
    return remSec > 0 ? `~${totalMin}m ${remSec}s` : `~${totalMin}m`;
  }
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return remMin > 0 ? `~${totalHours}h ${remMin}m` : `~${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `~${days}d ${remHours}h` : `~${days}d`;
}
