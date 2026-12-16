import { createHash, timingSafeEqual } from 'node:crypto';
export const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
export const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const uuid = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
export const digest = (value) => createHash('sha256').update(value).digest();
export const matchesTicket = (value, key) => hex(value) && !!key && timingSafeEqual(digest(value), key);
