export class ServiceError extends Error {
  statusCode: number;
  errors?: { field: string; message: string }[];

  constructor(
    message: string,
    statusCode = 400,
    errors?: { field: string; message: string }[]
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function fmtMoney(n: number): string {
  return round2(n).toFixed(2);
}

export function fmtQty(n: number): string {
  return (Math.round((n + Number.EPSILON) * 1000) / 1000).toFixed(3);
}

export function mapPgError(error: unknown, fallbackMessage: string): ServiceError {
  const err = error as { code?: string; constraint?: string; detail?: string };
  if (err?.code === '23505') {
    if (err.constraint?.includes('barcode')) {
      return new ServiceError('Barcode already exists.', 409, [
        { field: 'barcode', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('sku')) {
      return new ServiceError('SKU already exists.', 409, [
        { field: 'sku', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('phone')) {
      return new ServiceError('Phone number already exists.', 409, [
        { field: 'phone', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('email')) {
      return new ServiceError('Email already exists.', 409, [
        { field: 'email', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('name')) {
      return new ServiceError('A record with this name already exists.', 409);
    }
    return new ServiceError('Duplicate record conflict.', 409);
  }
  console.error(fallbackMessage, error);
  return new ServiceError(fallbackMessage, 500);
}

export function parseImagesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
