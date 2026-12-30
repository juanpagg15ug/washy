import webpush from 'web-push';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  configured: boolean;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  deviceLabel: string | null;
  enabled: boolean;
  createdAt?: Date | string | null;
  lastUsedAt?: Date | string | null;
}

export interface PushAction {
  action: string;
  title: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  requireInteraction?: boolean;
  actions?: PushAction[];
  batchId?: string;
}

export interface PushSendResult {
  ok: boolean;
  gone?: boolean;
  error?: string;
}

export interface PushDispatcher {
  isConfigured(): boolean;
  getPublicKey(): string | null;
  send(sub: PushSubscriptionRecord, payload: PushPayload): Promise<PushSendResult>;
}

export function loadVapidConfig(env: NodeJS.ProcessEnv = process.env): VapidConfig {
  const publicKey = (env.VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject = (env.VAPID_SUBJECT ?? '').trim() || 'mailto:washy@juanpagilg.site';
  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

export function createWebPushDispatcher(config: VapidConfig): PushDispatcher {
  if (config.configured) {
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  }

  return {
    isConfigured() {
      return config.configured;
    },
    getPublicKey() {
      return config.configured ? config.publicKey : null;
    },
    async send(sub, payload) {
      if (!config.configured) {
        return { ok: false, error: 'PUSH_NOT_CONFIGURED' };
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
          { TTL: 3600 }
        );
        return { ok: true };
      } catch (err: any) {
        const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : 0;
        if (statusCode === 404 || statusCode === 410) {
          return { ok: false, gone: true, error: `HTTP_${statusCode}` };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'PUSH_SEND_FAILED',
        };
      }
    },
  };
}

export function createNoopPushDispatcher(): PushDispatcher {
  return {
    isConfigured: () => false,
    getPublicKey: () => null,
    send: async () => ({ ok: false, error: 'PUSH_NOT_CONFIGURED' }),
  };
}
