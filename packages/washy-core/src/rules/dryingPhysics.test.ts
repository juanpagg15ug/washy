import { describe, expect, it } from 'vitest';
import { calculateDryingHoursAdvanced } from './dryingPhysics';

describe('calculateDryingHoursAdvanced', () => {
  it('acorta el secado con sol fuerte, viento y aire seco', () => {
    const hours = calculateDryingHoursAdvanced({
      temperatureC: 29,
      relativeHumidity: 30,
      cloudCover: 10,
      windSpeedKmh: 20,
      shortwaveRadiationWm2: 750,
      uvIndex: 8,
      dewPointC: 10,
    });
    expect(hours).toBeLessThanOrEqual(2);
    expect(hours).toBeGreaterThanOrEqual(1);
  });

  it('alarga el secado en clima frío, húmedo y cerca del punto de rocío', () => {
    const hours = calculateDryingHoursAdvanced({
      temperatureC: 9,
      relativeHumidity: 88,
      cloudCover: 90,
      windSpeedKmh: 1,
      shortwaveRadiationWm2: 50,
      uvIndex: 0,
      dewPointC: 8,
    });
    expect(hours).toBeGreaterThanOrEqual(8);
    expect(hours).toBeLessThanOrEqual(10);
  });

  it('funciona cuando faltan variables opcionales', () => {
    const hours = calculateDryingHoursAdvanced({
      temperatureC: 20,
      relativeHumidity: 55,
      cloudCover: 30,
    });
    expect(hours).toBe(3);
  });

  it('respeta los límites [1, 10]', () => {
    const fastest = calculateDryingHoursAdvanced({
      temperatureC: 40,
      relativeHumidity: 10,
      cloudCover: 0,
      windSpeedKmh: 40,
      shortwaveRadiationWm2: 1000,
      uvIndex: 11,
      dewPointC: 2,
    });
    const slowest = calculateDryingHoursAdvanced({
      temperatureC: 2,
      relativeHumidity: 98,
      cloudCover: 100,
      windSpeedKmh: 0,
      shortwaveRadiationWm2: 0,
      uvIndex: 0,
      dewPointC: 2,
    });
    expect(fastest).toBe(1);
    expect(slowest).toBe(10);
  });
});
