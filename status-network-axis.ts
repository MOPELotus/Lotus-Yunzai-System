export function statusNetworkAxis(values: readonly number[]) {
  const units = ["B/s", "KiB/s", "MiB/s", "GiB/s", "TiB/s"] as const;
  const peak = values.reduce((max, value) => Number.isFinite(value) && value >= 0 ? Math.max(max, value) : max, 0);
  let index = 0;
  let divisor = 1;
  while (peak / divisor >= 1024 && index < units.length - 1) {
    index++;
    divisor *= 1024;
  }
  return (value: number) => Number.isFinite(value) && value >= 0
    ? `${(value / divisor).toFixed(index === 0 ? 0 : 1)} ${units[index]}` : "";
}
