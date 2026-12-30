import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'washy_session';
export const OAUTH_STATE_COOKIE_NAME = 'washy_oauth_state';

export interface AuthConfig {
  googleClientId: string;
  googleClientSecret: string;
  allowedEmails: string[];
  sessionSecret: string;
  appOrigin: string;
  isProduction: boolean;
  googleConfigured: boolean;
  authRequired: boolean;
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  exp: number;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  purpose?: 'login' | 'calendar';
  userId?: string;
  exp: number;
}

export interface GoogleTokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scope?: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  tokens?: GoogleTokenResult;
}

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const isProduction = env.NODE_ENV === 'production';
  const googleClientId = (env.GOOGLE_CLIENT_ID ?? '').trim();
  const googleClientSecret = (env.GOOGLE_CLIENT_SECRET ?? '').trim();
  const allowedEmails = (env.ALLOWED_GOOGLE_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0);
  const rawSecret = (env.SESSION_SECRET ?? '').trim();
  const port = (env.PORT ?? '8081').trim() || '8081';
  const appOrigin = ((env.APP_ORIGIN ?? '').trim() || `http://localhost:${port}`).replace(/\/+$/, '');

  const googleConfigured = Boolean(
    googleClientId && googleClientSecret && allowedEmails.length > 0
  );
  const authRequired = isProduction || googleConfigured;
  const sessionSecret =
    rawSecret || (!isProduction ? crypto.randomBytes(32).toString('hex') : '');

  return {
    googleClientId,
    googleClientSecret,
    allowedEmails,
    sessionSecret,
    appOrigin,
    isProduction,
    googleConfigured,
    authRequired,
  };
}

/**
 * Fail-closed en producción: no arranca sin Google OAuth ni SESSION_SECRET robusto.
 */
export function validateAuthConfig(config: AuthConfig): void {
  if (config.isProduction) {
    if (!config.googleConfigured) {
      throw new Error(
        '[washy-api:auth] En producción debes configurar GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y ALLOWED_GOOGLE_EMAILS.'
      );
    }
    if (config.sessionSecret.length < 32) {
      throw new Error(
        '[washy-api:auth] En producción SESSION_SECRET debe tener al menos 32 caracteres.'
      );
    }
  }
}

export function createCodeChallenge(codeVerifier: string): string {
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  return {
    codeVerifier,
    codeChallenge: createCodeChallenge(codeVerifier),
  };
}

export function buildGoogleAuthUrl(
  config: AuthConfig,
  state: string,
  codeChallenge: string,
  options?: { extraScopes?: string[]; accessTypeOffline?: boolean; forceConsent?: boolean }
): string {
  const redirectUri = `${config.appOrigin}/api/auth/google/callback`;
  const scopes = ['openid', 'email', 'profile', ...(options?.extraScopes ?? [])].join(' ');
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: options?.forceConsent ? 'consent' : 'select_account',
  });
  if (options?.accessTypeOffline) {
    params.set('access_type', 'offline');
    params.set('include_granted_scopes', 'true');
  }
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function signPayload(payload: object, secret: string): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyPayload<T extends { exp: number }>(
  token: string | undefined,
  secret: string,
  nowMs: number = Date.now()
): T | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= nowMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function buildSetCookie(
  name: string,
  value: string,
  options: { maxAge: number; secure: boolean }
): string {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(options.maxAge))}`,
  ];
  if (options.secure) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function isEmailAllowed(email: string | undefined, allowedEmails: string[]): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allowedEmails.some((allowed) => allowed.trim().toLowerCase() === normalized);
}

export async function exchangeGoogleCode(
  config: AuthConfig,
  code: string,
  codeVerifier: string
): Promise<GoogleUserInfo> {
  const redirectUri = `${config.appOrigin}/api/auth/google/callback`;
  const body = new URLSearchParams({
    client_id: config.googleClientId,
    client_secret: config.googleClientSecret,
    code,
    code_verifier: codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed with status ${tokenRes.status}`);
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!tokenJson.access_token) {
    throw new Error('Google token response missing access_token');
  }

  const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });

  if (!userInfoRes.ok) {
    throw new Error(`Google userinfo request failed with status ${userInfoRes.status}`);
  }

  const info = (await userInfoRes.json()) as Partial<GoogleUserInfo>;
  if (!info.sub || !info.email) {
    throw new Error('Google userinfo response missing required fields');
  }

  return {
    sub: info.sub,
    email: info.email,
    email_verified: Boolean(info.email_verified),
    name: info.name || info.email,
    tokens: {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresIn: tokenJson.expires_in,
      scope: tokenJson.scope,
    },
  };
}
