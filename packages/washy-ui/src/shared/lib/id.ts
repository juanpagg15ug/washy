import { v4 as uuidv4 } from 'uuid';

/**
 * Generador UUID seguro para Web, iOS y Android (Hermes).
 * Usa crypto.randomUUID() cuando está disponible y cae a uuid v4 si no existe.
 */
export function createId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return uuidv4();
}
