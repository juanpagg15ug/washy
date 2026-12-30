export interface DryingPhysicsInput {
  temperatureC: number;
  relativeHumidity: number;
  cloudCover: number;
  windSpeedKmh?: number;
  shortwaveRadiationWm2?: number;
  uvIndex?: number;
  dewPointC?: number;
}

/**
 * Estima horas de secado al aire libre usando variables reales de Open-Meteo.
 * Mantiene compatibilidad cuando las variables avanzadas no están disponibles.
 */
export function calculateDryingHoursAdvanced(input: DryingPhysicsInput): number {
  let hours = 3.2;

  // Temperatura del aire
  if (input.temperatureC < 10) hours += 2.2;
  else if (input.temperatureC < 15) hours += 1.4;
  else if (input.temperatureC >= 28) hours -= 1.0;
  else if (input.temperatureC > 23) hours -= 0.5;

  // Humedad relativa
  if (input.relativeHumidity > 80) hours += 2.0;
  else if (input.relativeHumidity > 70) hours += 1.3;
  else if (input.relativeHumidity < 35) hours -= 0.7;
  else if (input.relativeHumidity < 45) hours -= 0.4;

  // Nubosidad
  if (input.cloudCover > 75) hours += 1.0;
  else if (input.cloudCover > 50) hours += 0.5;
  else if (input.cloudCover < 20) hours -= 0.2;

  // Viento (acelera evaporación con buena ventilación)
  if (typeof input.windSpeedKmh === 'number' && Number.isFinite(input.windSpeedKmh)) {
    if (input.windSpeedKmh >= 18) hours -= 0.9;
    else if (input.windSpeedKmh >= 10) hours -= 0.5;
    else if (input.windSpeedKmh < 3) hours += 0.4;
  }

  // Radiación solar directa (W/m²)
  if (
    typeof input.shortwaveRadiationWm2 === 'number' &&
    Number.isFinite(input.shortwaveRadiationWm2)
  ) {
    if (input.shortwaveRadiationWm2 >= 650) hours -= 0.7;
    else if (input.shortwaveRadiationWm2 >= 400) hours -= 0.3;
    else if (input.shortwaveRadiationWm2 < 120) hours += 0.5;
  }

  // Índice UV como refuerzo moderado de radiación
  if (typeof input.uvIndex === 'number' && Number.isFinite(input.uvIndex)) {
    if (input.uvIndex >= 7) hours -= 0.3;
    else if (input.uvIndex <= 1 && (input.shortwaveRadiationWm2 ?? 300) < 200) hours += 0.2;
  }

  // Margen al punto de rocío (si T - Td es pequeño, hay condensación/secado lento)
  if (typeof input.dewPointC === 'number' && Number.isFinite(input.dewPointC)) {
    const dewSpread = input.temperatureC - input.dewPointC;
    if (dewSpread <= 2) hours += 1.2;
    else if (dewSpread <= 5) hours += 0.5;
    else if (dewSpread >= 14) hours -= 0.4;
  }

  return Math.max(1, Math.min(10, Math.round(hours)));
}
