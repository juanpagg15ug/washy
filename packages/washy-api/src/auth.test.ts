import { describe, expect, it } from 'vitest';
import {
  buildSetCookie,
  createCodeChallenge,
  isEmailAllowed,
  loadAuthConfig,
  parseCookies,
  signPayload,
  validateAuthConfig,
  verifyPayload,
} from './auth';

describe('washy-api auth helpers', () => {
  const secret = 'a'.repeat(64);

  it('firma y verifica payloads válidos en round-trip', () => {
    const exp = Date.now() + 60_000;
    const token = signPayload({ userId: 'u1', email: 'juan@example.com', exp }, secret);
    const verified = verifyPayload<{ userId: string; email: string; exp: number }>(token, secret);
    expect(verified).toEqual({ userId: 'u1', email: 'juan@example.com', exp });
  });

  it('rechaza payload alterado, firma alterada y token expirado', () => {
    const futureExp = Date.now() + 60_000;
    const token = signPayload({ userId: 'u1', exp: futureExp }, secret);
    const [, sig] = token.split('.');

    const tamperedPayload = Buffer.from(
      JSON.stringify({ userId: 'admin', exp: futureExp }),
      'utf8'
    ).toString('base64url');
    expect(verifyPayload(`${tamperedPayload}.${sig}`, secret)).toBeNull();

    const tamperedSig = `${token}x`;
    expect(verifyPayload(tamperedSig, secret)).toBeNull();

    const expiredToken = signPayload({ userId: 'u1', exp: Date.now() - 1000 }, secret);
    expect(verifyPayload(expiredToken, secret)).toBeNull();
  });

  it('genera PKCE S256 determinista', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const c1 = createCodeChallenge(verifier);
    const c2 = createCodeChallenge(verifier);
    expect(c1).toBe(c2);
    expect(c1).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('valida allowlist de correos sin distinguir mayúsculas', () => {
    const allow = ['Juan@Example.com', 'pareja@example.com'];
    expect(isEmailAllowed('juan@example.com', allow)).toBe(true);
    expect(isEmailAllowed('  PAREJA@EXAMPLE.COM ', allow)).toBe(true);
    expect(isEmailAllowed('intruso@example.com', allow)).toBe(false);
    expect(isEmailAllowed('', allow)).toBe(false);
    expect(isEmailAllowed(undefined, allow)).toBe(false);
  });

  it('es fail-closed en NODE_ENV=production y permisivo en dev sin credenciales', () => {
    const prodMissing = loadAuthConfig({ NODE_ENV: 'production' });
    expect(() => validateAuthConfig(prodMissing)).toThrow(/GOOGLE_CLIENT_ID/);

    const prodWeakSecret = loadAuthConfig({
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'csec',
      ALLOWED_GOOGLE_EMAILS: 'owner@example.com',
      SESSION_SECRET: 'short',
    });
    expect(() => validateAuthConfig(prodWeakSecret)).toThrow(/32 caracteres/);

    const prodValid = loadAuthConfig({
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'csec',
      ALLOWED_GOOGLE_EMAILS: 'owner@example.com',
      SESSION_SECRET: 's'.repeat(40),
    });
    expect(() => validateAuthConfig(prodValid)).not.toThrow();
    expect(prodValid.authRequired).toBe(true);

    const devLocal = loadAuthConfig({ NODE_ENV: 'development' });
    expect(() => validateAuthConfig(devLocal)).not.toThrow();
    expect(devLocal.authRequired).toBe(false);
    expect(devLocal.sessionSecret.length).toBeGreaterThanOrEqual(32);
  });

  it('construye y parsea cookies HttpOnly SameSite=Lax', () => {
    const header = buildSetCookie('washy_session', 'abc.def', { maxAge: 3600, secure: true });
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Lax');
    expect(header).toContain('Secure');
    expect(header).toContain('Max-Age=3600');
    expect(parseCookies('foo=1; washy_session=abc.def')).toEqual({
      foo: '1',
      washy_session: 'abc.def',
    });
  });
});
