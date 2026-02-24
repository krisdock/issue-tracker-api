export function validateRequired(obj: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) {
    if (obj[field] === undefined || obj[field] === null || obj[field] === '') {
      return `Field '${field}' is required`;
    }
  }
  return null;
}

export function validateEnum(value: string, allowed: string[], fieldName: string): string | null {
  if (!allowed.includes(value)) {
    return `Invalid value for '${fieldName}'. Must be one of: ${allowed.join(', ')}`;
  }
  return null;
}

export function validateUUID(value: string | string[], fieldName: string): string | null {
  if (Array.isArray(value)) value = value[0];
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(value)) {
    return `Invalid UUID for '${fieldName}'`;
  }
  return null;
}

export function validateEmail(value: string): string | null {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(value)) {
    return 'Invalid email address';
  }
  return null;
}

export function validateSlug(value: string): string | null {
  const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  if (!slugRegex.test(value)) {
    return 'Invalid slug. Must be lowercase alphanumeric with hyphens';
  }
  return null;
}

export function validateUrl(value: string): string | null {
  try {
    new URL(value);
    return null;
  } catch {
    return 'Invalid URL';
  }
}
