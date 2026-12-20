export function timestampMs(value: unknown): number | undefined {
  const numeric = typeof value === "number" ? value :
    typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : undefined;
  let ms = NaN;
  if (numeric !== undefined) {
    ms = numeric * (Math.abs(numeric) < 1e11 ? 1000 : 1);
  } else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
    const datePart = value.slice(0, 10);
    const utcDate = new Date(datePart);
    if (Number.isFinite(utcDate.getTime()) && utcDate.toISOString().slice(0, 10) === datePart) ms = Date.parse(value);
  }
  return Number.isFinite(new Date(ms).getTime()) ? ms : undefined;
}

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true
});
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short"
});

export function reservationTime(value: unknown) {
  const ms = timestampMs(value);
  return ms === undefined ? undefined : `Reserved at ${clock.format(ms)} · ${date.format(ms)}`;
}

export function remainingSeconds(expiry: unknown, now = Date.now()) {
  return Math.max(0, Math.ceil(((timestampMs(expiry) ?? 0) - now) / 1000));
}
