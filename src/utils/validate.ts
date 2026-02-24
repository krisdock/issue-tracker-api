export class ValidationError extends Error {
  constructor(message: string) {
    super(`Validation: ${message}`);
    this.name = 'ValidationError';
  }
}

export function requireString(value: unknown, field: string, maxLength = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required and must be a non-empty string`);
  }
  if (value.trim().length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`);
  }
  return value.trim();
}

export function optionalString(value: unknown, field: string, maxLength = 5000): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a string`);
  }
  if (value.trim().length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`);
  }
  return value.trim();
}

export function requireEnum<T extends string>(value: unknown, field: string, allowed: T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

export function optionalEnum<T extends string>(value: unknown, field: string, allowed: T[]): T | undefined {
  if (value === undefined || value === null) return undefined;
  return requireEnum(value, field, allowed);
}

export function requireUUID(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a valid UUID`);
  }
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(value)) {
    throw new ValidationError(`${field} must be a valid UUID`);
  }
  return value;
}

export function optionalUUID(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  return requireUUID(value, field);
}

export function requireURL(value: unknown, field: string): string {
  const str = requireString(value, field, 2000);
  try {
    new URL(str);
    return str;
  } catch {
    throw new ValidationError(`${field} must be a valid URL`);
  }
}

export function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ValidationError(`${field} must be a non-empty array`);
  }
  return value.map((item, i) => {
    if (typeof item !== 'string') {
      throw new ValidationError(`${field}[${i}] must be a string`);
    }
    return item;
  });
}

export function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ValidationError(`${field} must be a boolean`);
  }
  return value;
}
