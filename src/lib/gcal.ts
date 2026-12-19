import { type BusyInterval, resolveTimeZone, zonedDateTimeToUtc } from "@/lib/schedule";

const GOOGLE_OAUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

function getGoogleCreds(): { clientId: string; clientSecret: string } {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google Calendar OAuth is not configured (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).");
  }
  return { clientId, clientSecret };
}

export function getGoogleRedirectUri(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, "")}/api/integrations/google/callback`;
}

export function buildGoogleOAuthUrl(params: { baseUrl: string; state: string }): string {
  const { clientId } = getGoogleCreds();
  const url = new URL(GOOGLE_OAUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getGoogleRedirectUri(params.baseUrl));
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly"
  );
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleCode(params: {
  baseUrl: string;
  code: string;
}): Promise<{ refreshToken: string | null; accessToken: string }> {
  const { clientId, clientSecret } = getGoogleCreds();
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleRedirectUri(params.baseUrl),
      grant_type: "authorization_code",
    }).toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Failed to exchange Google code.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
  };
}

export async function getGoogleAccessToken(refreshToken: string): Promise<string> {
  const { clientId, clientSecret } = getGoogleCreds();
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
    }).toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Failed to refresh Google token.");
  }
  return data.access_token;
}

export async function getGoogleBusyIntervals(params: {
  refreshToken: string | null | undefined;
  calendarId: string | null | undefined;
  timeMinIso: string;
  timeMaxIso: string;
}): Promise<BusyInterval[]> {
  if (!params.refreshToken || !isGoogleCalendarConfigured()) {
    return [];
  }

  try {
    const accessToken = await getGoogleAccessToken(params.refreshToken);
    const calId = params.calendarId?.trim() || "primary";
    const res = await fetch(`${GOOGLE_CALENDAR_API}/freeBusy`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin: params.timeMinIso,
        timeMax: params.timeMaxIso,
        items: [{ id: calId }],
      }),
    });

    if (!res.ok) return [];
    const data = (await res.json()) as {
      calendars?: Record<string, { busy?: Array<{ start?: string; end?: string }> }>;
    };
    const busyList = data.calendars?.[calId]?.busy ?? [];
    const intervals: BusyInterval[] = [];
    for (const item of busyList) {
      if (!item.start || !item.end) continue;
      const startMs = Date.parse(item.start);
      const endMs = Date.parse(item.end);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        intervals.push({ startMs, endMs });
      }
    }
    return intervals;
  } catch {
    return [];
  }
}

export async function createGoogleCalendarEvent(params: {
  refreshToken: string | null | undefined;
  calendarId: string | null | undefined;
  timeZone: string;
  scheduledDate: string;
  startTime: string;
  durationMinutes: number;
  summary: string;
  location: string;
  description: string;
}): Promise<{ created: boolean; eventId: string | null; error?: string }> {
  if (!params.refreshToken || !isGoogleCalendarConfigured()) {
    return { created: false, eventId: null };
  }

  const startUtc = zonedDateTimeToUtc(params.scheduledDate, params.startTime, params.timeZone);
  if (!startUtc) {
    return { created: false, eventId: null, error: "Invalid appointment time." };
  }
  const endUtc = new Date(startUtc.getTime() + params.durationMinutes * 60_000);

  try {
    const accessToken = await getGoogleAccessToken(params.refreshToken);
    const calId = encodeURIComponent(params.calendarId?.trim() || "primary");
    const res = await fetch(`${GOOGLE_CALENDAR_API}/calendars/${calId}/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: params.summary,
        location: params.location,
        description: params.description,
        start: {
          dateTime: startUtc.toISOString(),
          timeZone: resolveTimeZone(params.timeZone),
        },
        end: {
          dateTime: endUtc.toISOString(),
          timeZone: resolveTimeZone(params.timeZone),
        },
      }),
    });

    const data = (await res.json()) as { id?: string; error?: { message?: string } };
    if (!res.ok || !data.id) {
      return {
        created: false,
        eventId: null,
        error: data.error?.message || `Google Calendar returned HTTP ${res.status}`,
      };
    }

    return { created: true, eventId: data.id };
  } catch (err) {
    return {
      created: false,
      eventId: null,
      error: err instanceof Error ? err.message : "Failed to create Google Calendar event.",
    };
  }
}
