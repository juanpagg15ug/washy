import { describe, expect, it } from 'vitest';
import { parseDeviceSummary } from './deviceLabel';

describe('parseDeviceSummary (Google Devices style labels)', () => {
  it('identifica teléfono Android con Chrome', () => {
    const res = parseDeviceSummary(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
    );
    expect(res).toEqual({
      kind: 'phone',
      os: 'Android',
      browser: 'Chrome',
      defaultLabel: 'Android · Chrome',
    });
  });

  it('identifica PC Windows con Edge', () => {
    const res = parseDeviceSummary(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0'
    );
    expect(res).toEqual({
      kind: 'desktop',
      os: 'Windows',
      browser: 'Edge',
      defaultLabel: 'Windows · Edge',
    });
  });

  it('identifica iPad con Safari como tablet', () => {
    const res = parseDeviceSummary(
      'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    );
    expect(res).toEqual({
      kind: 'tablet',
      os: 'iPad',
      browser: 'Safari',
      defaultLabel: 'iPad · Safari',
    });
  });

  it('identifica iPhone con Safari como teléfono', () => {
    const res = parseDeviceSummary(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    );
    expect(res).toEqual({
      kind: 'phone',
      os: 'iPhone',
      browser: 'Safari',
      defaultLabel: 'iPhone · Safari',
    });
  });

  it('devuelve un fallback legible si no hay User-Agent', () => {
    expect(parseDeviceSummary(null)).toEqual({
      kind: 'desktop',
      os: 'Dispositivo',
      browser: 'Navegador',
      defaultLabel: 'Dispositivo web',
    });
  });
});
