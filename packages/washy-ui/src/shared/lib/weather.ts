import { calculateDryingHoursAdvanced } from 'washy-core/src/rules/dryingPhysics';

export interface DryingEstimate {
  dryingHours: number;
  sunsetHour: number;
  rainLikely: boolean;
  windSpeedKmh?: number;
  uvIndex?: number;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
let cachedEstimate: { data: DryingEstimate; fetchedAt: number } | null = null;

export function calculateDryingHours(
  temp: number,
  humidity: number,
  cloudCover: number,
  extras?: {
    windSpeedKmh?: number;
    shortwaveRadiationWm2?: number;
    uvIndex?: number;
    dewPointC?: number;
  }
): number {
  return calculateDryingHoursAdvanced({
    temperatureC: temp,
    relativeHumidity: humidity,
    cloudCover,
    ...extras,
  });
}

export async function fetchDryingEstimate(forceRefresh = false): Promise<DryingEstimate> {
  if (
    !forceRefresh &&
    cachedEstimate &&
    Date.now() - cachedEstimate.fetchedAt < WEATHER_CACHE_TTL_MS
  ) {
    return cachedEstimate.data;
  }

  try {
    const ipRes = await fetch('https://get.geojs.io/v1/ip/geo.json');
    const ipData = await ipRes.json();
    if (ipData.latitude && ipData.longitude) {
      const currentFields = [
        'temperature_2m',
        'relative_humidity_2m',
        'cloud_cover',
        'wind_speed_10m',
        'shortwave_radiation',
        'uv_index',
        'dew_point_2m',
      ].join(',');
      const weatherRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${ipData.latitude}&longitude=${ipData.longitude}&daily=sunset&current=${currentFields}&hourly=precipitation_probability&forecast_hours=4&timezone=auto`
      );
      const weatherData = await weatherRes.json();
      if (weatherData?.daily?.sunset?.[0] && weatherData?.current) {
        const sunsetDate = new Date(weatherData.daily.sunset[0]);
        const sunsetHour = sunsetDate.getHours() + sunsetDate.getMinutes() / 60;
        const {
          temperature_2m,
          relative_humidity_2m,
          cloud_cover,
          wind_speed_10m,
          shortwave_radiation,
          uv_index,
          dew_point_2m,
        } = weatherData.current;
        const dryingHours = calculateDryingHours(
          temperature_2m,
          relative_humidity_2m,
          cloud_cover,
          {
            windSpeedKmh: wind_speed_10m,
            shortwaveRadiationWm2: shortwave_radiation,
            uvIndex: uv_index,
            dewPointC: dew_point_2m,
          }
        );
        const precipList: number[] = Array.isArray(weatherData?.hourly?.precipitation_probability)
          ? weatherData.hourly.precipitation_probability
          : [];
        const rainLikely = precipList.some((p) => typeof p === 'number' && p >= 50);

        const data: DryingEstimate = {
          dryingHours,
          sunsetHour,
          rainLikely,
          windSpeedKmh: typeof wind_speed_10m === 'number' ? wind_speed_10m : undefined,
          uvIndex: typeof uv_index === 'number' ? uv_index : undefined,
        };
        cachedEstimate = { data, fetchedAt: Date.now() };
        return data;
      }
    }
  } catch (e) {
    console.warn('No se pudo obtener el clima real, usando defaults.', e);
  }
  return { dryingHours: 4, sunsetHour: 18, rainLikely: false };
}
