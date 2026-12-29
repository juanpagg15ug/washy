export interface DryingEstimate {
  dryingHours: number;
  sunsetHour: number;
  rainLikely: boolean;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
let cachedEstimate: { data: DryingEstimate; fetchedAt: number } | null = null;

export function calculateDryingHours(temp: number, humidity: number, cloudCover: number): number {
  let hours = 3;
  if (temp < 15) hours += 1.5;
  else if (temp > 25) hours -= 1;
  if (humidity > 70) hours += 1.5;
  else if (humidity < 40) hours -= 0.5;
  if (cloudCover > 60) hours += 1;
  return Math.max(1, Math.round(hours));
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
      const weatherRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${ipData.latitude}&longitude=${ipData.longitude}&daily=sunset&current=temperature_2m,relative_humidity_2m,cloud_cover&hourly=precipitation_probability&forecast_hours=4&timezone=auto`
      );
      const weatherData = await weatherRes.json();
      if (weatherData?.daily?.sunset?.[0] && weatherData?.current) {
        const sunsetDate = new Date(weatherData.daily.sunset[0]);
        const sunsetHour = sunsetDate.getHours() + sunsetDate.getMinutes() / 60;
        const { temperature_2m, relative_humidity_2m, cloud_cover } = weatherData.current;
        const dryingHours = calculateDryingHours(temperature_2m, relative_humidity_2m, cloud_cover);
        const precipList: number[] = Array.isArray(weatherData?.hourly?.precipitation_probability)
          ? weatherData.hourly.precipitation_probability
          : [];
        const rainLikely = precipList.some((p) => typeof p === 'number' && p >= 50);

        const data: DryingEstimate = { dryingHours, sunsetHour, rainLikely };
        cachedEstimate = { data, fetchedAt: Date.now() };
        return data;
      }
    }
  } catch (e) {
    console.warn('No se pudo obtener el clima real, usando defaults.', e);
  }
  return { dryingHours: 4, sunsetHour: 18, rainLikely: false };
}
