// Shared by the edge functions. Plain TypeScript with no imports and no Deno APIs, so Node tests
// load it too. Folders starting with "_" are not deployed as functions.

/** Used when the CLAUDE_MODEL secret isn't set. */
export const DEFAULT_MODEL = 'claude-sonnet-5-5';

/** An error whose message is safe to show to the caller. */
export class HttpError extends Error {
  status: number;
  headers: Record<string, string>;
  constructor(status: number, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ...headers },
  });

export const bearerToken = (req: Request): string | null =>
  /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1] ?? null;

/** Reads a JSON body of at most `maxChars` characters. */
export async function readJson(req: Request, maxChars = 20_000): Promise<unknown> {
  const raw = await req.text();
  if (raw.length > maxChars) throw new HttpError(413, 'Request body too large.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Body must be JSON.');
  }
}

// ---------------------------------------------------------------------------
// Time in a city's timezone, using the same rules as the database
// ---------------------------------------------------------------------------
/** The wall-clock time in `tz` at moment `at`, as milliseconds on a UTC scale (for date maths). */
export function wallClockMs(tz: string, at: Date): number {
  const parts: Record<string, string> = {};
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (const part of format.formatToParts(at)) parts[part.type] = part.value;
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
}

export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today's calendar date in the city. */
export function localDate(tz: string, at: Date): string {
  return isoDay(wallClockMs(tz, at));
}

/** Local "HH:MM" in the city. */
export function localTime(tz: string, at: Date): string {
  return new Date(wallClockMs(tz, at)).toISOString().slice(11, 16);
}

/** ((now at time zone tz) - 6 hours)::date, so 00:30 Thursday is still Wednesday night. */
export function nightDate(tz: string, at: Date): string {
  return isoDay(wallClockMs(tz, at) - 6 * 3600 * 1000);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayName = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

export const addDays = (day: string, days: number) => isoDay(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000);

/** Seconds on a night's clock, which starts at 06:00 ("06:00" -> 0, "00:30" -> 66600), like SQL. */
export function nightSeconds(time: string): number {
  const [h, m, s] = time.split(':').map(Number);
  return (h * 3600 + m * 60 + (s || 0) + 64800) % 86400;
}

/** Night-clock seconds back to wall-clock "HH:MM" (values past 86400 wrap round). */
export function clockTime(nightSecs: number): string {
  const secs = (((Math.round(nightSecs) + 21600) % 86400) + 86400) % 86400;
  return `${String(Math.floor(secs / 3600)).padStart(2, '0')}:${String(Math.floor((secs % 3600) / 60)).padStart(2, '0')}`;
}
