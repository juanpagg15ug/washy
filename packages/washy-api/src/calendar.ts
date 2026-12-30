import type { AuthConfig } from './auth';

export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export interface GoogleCalendarConnectionRecord {
  userId: string;
  refreshToken: string;
  accessToken: string | null;
  expiresAt: Date | null;
  scope: string | null;
  calendarId: string;
  eventTag: string | null;
  enabled: boolean;
  lastSyncedAt: Date | null;
  lastError: string | null;
}

export interface CalendarTokenUpdate {
  accessToken: string;
  expiresAt: Date;
}

export interface CalendarEventSyncInput {
  batchId: string;
  batchNumber?: string | null;
  label?: string | null;
  eventTag?: string | null;
  scheduledAtIso: string;
  durationMins?: number;
  existingEventId?: string | null;
  appOrigin: string;
}

export interface CalendarBusyInterval {
  start: string;
  end: string;
}

export interface CalendarSyncClient {
  upsertBatchEvent(
    conn: GoogleCalendarConnectionRecord,
    input: CalendarEventSyncInput
  ): Promise<{ eventId: string; updatedToken?: CalendarTokenUpdate }>;
  deleteBatchEvent(
    conn: GoogleCalendarConnectionRecord,
    eventId: string
  ): Promise<{ ok: boolean; updatedToken?: CalendarTokenUpdate }>;
  listBusyIntervals?(
    conn: GoogleCalendarConnectionRecord,
    timeMinIso: string,
    timeMaxIso: string
  ): Promise<{ busy: CalendarBusyInterval[]; updatedToken?: CalendarTokenUpdate }>;
}

export function normalizeEventTag(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
  return withHash.slice(0, 40);
}

async function readGoogleErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as {
      error?: { message?: string; status?: string; errors?: Array<{ reason?: string; message?: string }> };
    };
    const reason = json?.error?.errors?.[0]?.reason;
    const message = json?.error?.message || json?.error?.errors?.[0]?.message;
    if (reason === 'accessNotConfigured' || (message && message.includes('has not been used in project'))) {
      return 'La API de Google Calendar no estaba habilitada en Google Cloud (washy-os-app).';
    }
    if (reason === 'insufficientPermissions') {
      return 'Falta permiso de Google Calendar. Desconecta y vuelve a conectar.';
    }
    if (message) {
      return `${fallback} (${message})`;
    }
  } catch {
    // ignore non-JSON body
  }
  return fallback;
}

export function buildCalendarEventPayload(input: CalendarEventSyncInput) {
  const startDate = new Date(input.scheduledAtIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error('INVALID_SCHEDULE_DATE');
  }
  const durationMins =
    typeof input.durationMins === 'number' && Number.isFinite(input.durationMins) && input.durationMins > 0
      ? Math.round(input.durationMins)
      : 60;
  const endDate = new Date(startDate.getTime() + durationMins * 60 * 1000);

  const displayName =
    (input.label && input.label.trim()) ||
    (input.batchNumber && input.batchNumber.trim()) ||
    'Tanda agendada';
  const baseSummary = input.batchNumber && input.label?.trim()
    ? `Lavado · ${input.batchNumber.trim()} · ${input.label.trim()}`
    : `Lavado · ${displayName}`;
  const tag = normalizeEventTag(input.eventTag);
  const summary = tag ? `${baseSummary} ${tag}` : baseSummary;

  const link = `${input.appOrigin.replace(/\/+$/, '')}/batch/${encodeURIComponent(input.batchId)}`;
  const descriptionLines = [
    'Tanda agendada desde Washy.',
    `Abrir en Washy: ${link}`,
  ];
  if (tag) {
    descriptionLines.push(`Etiqueta: ${tag}`);
  }
  const description = descriptionLines.join('\n');

  return {
    summary,
    description,
    start: { dateTime: startDate.toISOString() },
    end: { dateTime: endDate.toISOString() },
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 10 }],
    },
    extendedProperties: {
      private: {
        washyBatchId: input.batchId,
      },
    },
  };
}

export function createGoogleCalendarClient(authConfig: AuthConfig): CalendarSyncClient {
  async function getValidAccessToken(
    conn: GoogleCalendarConnectionRecord
  ): Promise<{ token: string; updatedToken?: CalendarTokenUpdate }> {
    const now = Date.now();
    const expiresMs = conn.expiresAt instanceof Date ? conn.expiresAt.getTime() : 0;
    if (conn.accessToken && expiresMs > now + 60 * 1000) {
      return { token: conn.accessToken };
    }

    const body = new URLSearchParams({
      client_id: authConfig.googleClientId,
      client_secret: authConfig.googleClientSecret,
      refresh_token: conn.refreshToken,
      grant_type: 'refresh_token',
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!tokenRes.ok) {
      throw new Error(`No pudimos renovar el acceso a Google Calendar (HTTP ${tokenRes.status}).`);
    }

    const json = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) {
      throw new Error('Google no devolvió un token válido para Calendar.');
    }

    const expiresInSecs = typeof json.expires_in === 'number' ? json.expires_in : 3600;
    const expiresAt = new Date(now + expiresInSecs * 1000);
    return {
      token: json.access_token,
      updatedToken: { accessToken: json.access_token, expiresAt },
    };
  }

  return {
    async upsertBatchEvent(conn, input) {
      const { token, updatedToken } = await getValidAccessToken(conn);
      const calendarId = encodeURIComponent(conn.calendarId || 'primary');
      const payload = buildCalendarEventPayload(input);
      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };

      if (input.existingEventId) {
        const patchUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(input.existingEventId)}`;
        const patchRes = await fetch(patchUrl, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
        if (patchRes.ok) {
          const data = (await patchRes.json()) as { id?: string };
          return { eventId: data.id || input.existingEventId, updatedToken };
        }
        if (patchRes.status !== 404 && patchRes.status !== 410) {
          throw new Error(
            await readGoogleErrorMessage(
              patchRes,
              `Error al actualizar el evento en Google Calendar (HTTP ${patchRes.status}).`
            )
          );
        }
      }

      const createUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;
      const createRes = await fetch(createUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!createRes.ok) {
        throw new Error(
          await readGoogleErrorMessage(
            createRes,
            `Error al crear el evento en Google Calendar (HTTP ${createRes.status}).`
          )
        );
      }
      const created = (await createRes.json()) as { id?: string };
      if (!created.id) {
        throw new Error('Google Calendar no devolvió el identificador del evento.');
      }
      return { eventId: created.id, updatedToken };
    },

    async deleteBatchEvent(conn, eventId) {
      const { token, updatedToken } = await getValidAccessToken(conn);
      const calendarId = encodeURIComponent(conn.calendarId || 'primary');
      const url = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`;
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok || res.status === 404 || res.status === 410) {
        return { ok: true, updatedToken };
      }
      throw new Error(
        await readGoogleErrorMessage(
          res,
          `Error al quitar el evento de Google Calendar (HTTP ${res.status}).`
        )
      );
    },

    async listBusyIntervals(conn, timeMinIso, timeMaxIso) {
      const { token, updatedToken } = await getValidAccessToken(conn);
      const calendarId = conn.calendarId || 'primary';
      const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          timeMin: timeMinIso,
          timeMax: timeMaxIso,
          items: [{ id: calendarId }],
        }),
      });
      if (!res.ok) {
        throw new Error(
          await readGoogleErrorMessage(
            res,
            `Error al consultar disponibilidad en Google Calendar (HTTP ${res.status}).`
          )
        );
      }
      const data = (await res.json()) as {
        calendars?: Record<string, { busy?: Array<{ start?: string; end?: string }> }>;
      };
      const rawBusy = data.calendars?.[calendarId]?.busy ?? [];
      const busy: CalendarBusyInterval[] = rawBusy
        .filter((b): b is { start: string; end: string } =>
          typeof b.start === 'string' && typeof b.end === 'string'
        )
        .map((b) => ({ start: b.start, end: b.end }));
      return { busy, updatedToken };
    },
  };
}

export function createNoopCalendarClient(): CalendarSyncClient {
  return {
    async upsertBatchEvent() {
      throw new Error('CALENDAR_NOT_CONFIGURED');
    },
    async deleteBatchEvent() {
      return { ok: false };
    },
  };
}
