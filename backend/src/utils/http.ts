import { Response } from 'express';
import { z } from 'zod';
import { ServiceError } from '../services/supermarketService.ts';

/** Standardize error responses for Zod validation, ServiceError, and unexpected failures. */
export function sendError(res: Response, error: unknown) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors: error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    });
  }
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      ...(error.errors ? { errors: error.errors } : {}),
    });
  }
  console.error('Unhandled API error:', error);
  return res.status(500).json({
    success: false,
    message: 'An unexpected server error occurred.',
  });
}

/** Parse a positive integer route parameter or throw a 400 ServiceError. */
export function parsePositiveId(raw: unknown, label = 'resource ID'): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ServiceError(`Invalid ${label}.`, 400);
  }
  return id;
}
