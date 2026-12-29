export type DeviceKind = 'phone' | 'tablet' | 'desktop';

export interface DeviceSummary {
  kind: DeviceKind;
  os: string;
  browser: string;
  defaultLabel: string;
}

/**
 * Resume un User-Agent en lenguaje claro para listar dispositivos
 * (inspirado en Google "Tus dispositivos" / Encontrar mi dispositivo).
 */
export function parseDeviceSummary(userAgent: string | null | undefined): DeviceSummary {
  const ua = (userAgent ?? '').trim();
  if (!ua) {
    return {
      kind: 'desktop',
      os: 'Dispositivo',
      browser: 'Navegador',
      defaultLabel: 'Dispositivo web',
    };
  }

  const lower = ua.toLowerCase();

  let os = 'Equipo';
  let kind: DeviceKind = 'desktop';

  if (lower.includes('ipad')) {
    os = 'iPad';
    kind = 'tablet';
  } else if (lower.includes('iphone')) {
    os = 'iPhone';
    kind = 'phone';
  } else if (lower.includes('android')) {
    os = 'Android';
    kind = lower.includes('mobile') ? 'phone' : 'tablet';
  } else if (lower.includes('windows')) {
    os = 'Windows';
    kind = 'desktop';
  } else if (lower.includes('mac os x') || lower.includes('macintosh')) {
    os = 'Mac';
    kind = 'desktop';
  } else if (lower.includes('linux')) {
    os = 'Linux';
    kind = 'desktop';
  }

  let browser = 'Navegador';
  if (lower.includes('edg/') || lower.includes('edga/') || lower.includes('edgios/')) {
    browser = 'Edge';
  } else if (lower.includes('opr/') || lower.includes('opera')) {
    browser = 'Opera';
  } else if (lower.includes('samsungbrowser')) {
    browser = 'Samsung Internet';
  } else if (lower.includes('firefox/') || lower.includes('fxios/')) {
    browser = 'Firefox';
  } else if (lower.includes('chrome/') || lower.includes('crios/')) {
    browser = 'Chrome';
  } else if (lower.includes('safari/')) {
    browser = 'Safari';
  }

  return {
    kind,
    os,
    browser,
    defaultLabel: `${os} · ${browser}`,
  };
}
