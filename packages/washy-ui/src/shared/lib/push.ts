import { Platform } from 'react-native';
import {
  fetchPushPublicKey,
  subscribePush,
  unsubscribePush,
} from './api';

export type WebPushPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function isWebPushSupported(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getWebNotificationPermission(): WebPushPermission {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission as WebPushPermission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

async function getReadyRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js');
}

export async function getCurrentWebPushEndpoint(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function enableWebPushOnDevice(): Promise<{
  endpoint: string;
  subscribedCount: number;
}> {
  if (!isWebPushSupported()) {
    throw new Error('UNSUPPORTED');
  }

  const keyInfo = await fetchPushPublicKey();
  if (!keyInfo.configured || !keyInfo.publicKey) {
    throw new Error('PUSH_NOT_CONFIGURED');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('PERMISSION_DENIED');
  }

  const reg = await getReadyRegistration();
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(keyInfo.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey as BufferSource,
    });
  }

  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!sub.endpoint || !p256dh || !auth) {
    throw new Error('INVALID_SUBSCRIPTION');
  }

  const res = await subscribePush({
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  });

  return { endpoint: sub.endpoint, subscribedCount: res.subscribedCount };
}

export async function hashEndpoint(endpoint: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const encoded = new TextEncoder().encode(endpoint);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export async function disableWebPushOnDevice(): Promise<{ subscribedCount: number }> {
  if (!isWebPushSupported()) {
    return { subscribedCount: 0 };
  }
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  const endpoint = sub?.endpoint ?? null;

  if (sub) {
    await sub.unsubscribe().catch(() => {});
  }
  if (endpoint) {
    const res = await unsubscribePush(endpoint);
    return { subscribedCount: res.subscribedCount };
  }
  return { subscribedCount: 0 };
}
