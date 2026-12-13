import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof z.ZodError) {
    return res.status(422).json({
      error: { code: 'VALIDATION_FAILED', message: 'Revisa los datos de la solicitud' },
    });
  }

  if (err instanceof Error && 'code' in err) {
    if (err.code === 'P2002')
      return res.status(409).json({ error: { code: 'DUPLICATE', message: 'El registro ya existe' } });
    if (['P1001', 'P2024', 'P2028', 'P2034', 'ECONNREFUSED'].includes(String(err.code)))
      return res
        .status(503)
        .json({ error: { code: 'DATABASE', message: 'Servicio temporalmente no disponible' } });
  }
  const type = err instanceof Error && 'type' in err ? err.type : undefined;

  if (type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'MALFORMED_JSON', message: 'El cuerpo JSON no es válido' },
    });
  }

  if (type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'La solicitud supera el tamaño permitido' },
    });
  }

  console.error('Error en la API', err instanceof Error ? err.name : 'UnknownError');
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' },
  });
}
