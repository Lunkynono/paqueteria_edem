import type { RequestHandler } from 'express';
import { identity, type Actor, type Role } from '../adapters/identity.js';
import { AppError } from '../errors/app-error.js';
declare global {
  namespace Express {
    interface Request {
      actor: Actor;
    }
  }
}
export function access(...roles: Role[]): RequestHandler {
  return async (req, _res, next) => {
    req.actor = await identity.session(
      req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '',
    );
    if (roles.length && !roles.includes(req.actor.role))
      throw new AppError(403, 'ROLE', 'Tu cuenta no tiene acceso a esta operación');
    next();
  };
}
const buckets = new Map<string, { count: number; until: number }>();
export function limit(group: string, max: number): RequestHandler {
  return (req, _res, next) => {
    const key = group + ':' + (req.actor?.id ?? req.ip);
    const now = Date.now();
    for (const [k, v] of buckets) if (v.until <= now) buckets.delete(k);
    const bucket = buckets.get(key) ?? { count: 0, until: now + 60000 };
    buckets.set(key, bucket);
    if (++bucket.count > max)
      throw new AppError(429, 'LIMIT', 'Demasiados intentos. Espera un minuto.');
    next();
  };
}
