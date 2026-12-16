const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Use the Atlas publication timestamp, not the event or official source date.
export function isNewPublication(publishedAt: string | undefined, now: number): boolean {
  if (!publishedAt) return false;
  const age = now - Date.parse(publishedAt);
  return age >= 0 && age < NEW_WINDOW_MS;
}
