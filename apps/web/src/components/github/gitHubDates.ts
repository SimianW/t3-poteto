/** Formats a calendar date as written, whatever zone the reader is in. */
export function formatDate(date: string, locale: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
}

/** The calendar date it is here at that moment. */
export function localDate(at: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
