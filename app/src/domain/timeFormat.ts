// Timestamp formatting for the history timeline (PLAN §3 / m10): events on
// the current local day show time-only; anything older shows date + time.

/** Same local day as now → "2:14 PM"; otherwise "Jan 5, 2:14 PM"
 * (toLocaleDateString + toLocaleTimeString). */
export function formatEventTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameLocalDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameLocalDay) return d.toLocaleTimeString();
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}
