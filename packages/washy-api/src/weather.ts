import { calculateDryingHoursAdvanced } from 'washy-core/src/rules/dryingPhysics';

export interface ServerDryingEstimate {
  dryingHours: number;
  sunsetHour: number;
  rainLikely: boolean;
  temperatureC?: number;
  relativeHumidity?: number;
  windSpeedKmh?: number;
  uvIndex?: number;
  locationLabel: string;
  source: 'open-meteo' | 'fallback';
}

// Guatemala, Zona 16 (por defecto; configurable vía WASHY_LAT / WASHY_LON / WASHY_TZ)
const DEFAULT_LAT = 14.614;
const DEFAULT_LON = -90.483;
const DEFAULT_TZ = 'America/Guatemala';
const DEFAULT_LABEL = 'Guatemala · Zona 16';
const CACHE_TTL_MS = 15 * 60 * 1000;

let cached: { data: ServerDryingEstimate; fetchedAt: number } | null = null;

function parseSunsetHour(isoOrLocal: string): number | null {
  // Open-Meteo devuelve p.ej. "2026-12-29T17:42" en timezone=America/Guatemala
  const match = isoOrLocal.match(/T(\d{2}):(\d{2})/);
  if (match && match[1] && match[2]) {
    return Number.parseInt(match[1], 10) + Number.parseInt(match[2], 10) / 60;
  }
  const d = new Date(isoOrLocal);
  if (Number.isNaN(d.getTime())) return null;
  return d.getHours() + d.getMinutes() / 60;
}

export async function fetchServerDryingEstimate(
  env: NodeJS.ProcessEnv = process.env
): Promise<ServerDryingEstimate> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const lat = Number.parseFloat(env.WASHY_LAT ?? '') || DEFAULT_LAT;
  const lon = Number.parseFloat(env.WASHY_LON ?? '') || DEFAULT_LON;
  const tz = (env.WASHY_TZ ?? '').trim() || DEFAULT_TZ;
  const locationLabel = (env.WASHY_LOCATION_LABEL ?? '').trim() || DEFAULT_LABEL;

  try {
    const currentFields = [
      'temperature_2m',
      'relative_humidity_2m',
      'cloud_cover',
      'wind_speed_10m',
      'shortwave_radiation',
      'uv_index',
      'dew_point_2m',
    ].join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=sunset&current=${currentFields}&hourly=precipitation_probability&forecast_hours=4&timezone=${encodeURIComponent(tz)}`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const data = (await res.json()) as any;
    const sunsetRaw: string | undefined = data?.daily?.sunset?.[0];
    const current = data?.current;

    if (sunsetRaw && current) {
      const sunsetHour = parseSunsetHour(sunsetRaw) ?? 18;
      const dryingHours = calculateDryingHoursAdvanced({
        temperatureC: current.temperature_2m,
        relativeHumidity: current.relative_humidity_2m,
        cloudCover: current.cloud_cover,
        windSpeedKmh: current.wind_speed_10m,
        shortwaveRadiationWm2: current.shortwave_radiation,
        uvIndex: current.uv_index,
        dewPointC: current.dew_point_2m,
      });
      const precipList: number[] = Array.isArray(data?.hourly?.precipitation_probability)
        ? data.hourly.precipitation_probability
        : [];
      const rainLikely = precipList.some((p) => typeof p === 'number' && p >= 50);

      const estimate: ServerDryingEstimate = {
        dryingHours,
        sunsetHour,
        rainLikely,
        temperatureC: typeof current.temperature_2m === 'number' ? current.temperature_2m : undefined,
        relativeHumidity:
          typeof current.relative_humidity_2m === 'number'
            ? current.relative_humidity_2m
            : undefined,
        windSpeedKmh: typeof current.wind_speed_10m === 'number' ? current.wind_speed_10m : undefined,
        uvIndex: typeof current.uv_index === 'number' ? current.uv_index : undefined,
        locationLabel,
        source: 'open-meteo',
      };
      cached = { data: estimate, fetchedAt: Date.now() };
      return estimate;
    }
  } catch {
    // fail-soft fallback
  }

  return {
    dryingHours: 4,
    sunsetHour: 18,
    rainLikely: false,
    locationLabel,
    source: 'fallback',
  };
}
