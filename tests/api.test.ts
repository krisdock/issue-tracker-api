import { describe, it, expect, afterAll } from 'vitest';
import { requireString, optionalString, requireEnum, optionalEnum, requireUUID, optionalUUID, requireURL, requireStringArray, ValidationError } from '../src/utils/validate';
import { Pool } from 'pg';

// Use a separate pool for tests
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

afterAll(async () => {
  await pool.end();
});

describe('Validation Utilities', () => {
  describe('requireString', () => {
    it('should return trimmed string for valid input', () => {
      expect(requireString('  hello  ', 'field')).toBe('hello');
    });

    it('should throw for empty string', () => {
      expect(() => requireString('', 'field')).toThrow('Validation');
    });

    it('should throw for non-string', () => {
      expect(() => requireString(123 as any, 'field')).toThrow('Validation');
    });

    it('should throw for string exceeding max length', () => {
      expect(() => requireString('a'.repeat(501), 'field')).toThrow('Validation');
    });
  });

  describe('optionalString', () => {
    it('should return undefined for null/undefined', () => {
      expect(optionalString(undefined, 'field')).toBeUndefined();
      expect(optionalString(null, 'field')).toBeUndefined();
    });

    it('should return trimmed string for valid input', () => {
      expect(optionalString('hello', 'field')).toBe('hello');
    });
  });

  describe('requireEnum', () => {
    it('should return value if in allowed list', () => {
      expect(requireEnum('a', 'field', ['a', 'b', 'c'])).toBe('a');
    });

    it('should throw for value not in allowed list', () => {
      expect(() => requireEnum('d', 'field', ['a', 'b', 'c'])).toThrow('Validation');
    });
  });

  describe('optionalEnum', () => {
    it('should return undefined for null/undefined', () => {
      expect(optionalEnum(undefined, 'field', ['a'])).toBeUndefined();
    });
  });

  describe('requireUUID', () => {
    it('should accept valid UUID', () => {
      const uuid = '550e8400-e29b-41d4-a716-446655440000';
      expect(requireUUID(uuid, 'field')).toBe(uuid);
    });

    it('should reject invalid UUID', () => {
      expect(() => requireUUID('not-a-uuid', 'field')).toThrow('Validation');
    });
  });

  describe('optionalUUID', () => {
    it('should return null for null/undefined', () => {
      expect(optionalUUID(null, 'field')).toBeNull();
      expect(optionalUUID(undefined, 'field')).toBeNull();
    });
  });

  describe('requireURL', () => {
    it('should accept valid URL', () => {
      expect(requireURL('https://example.com/webhook', 'field')).toBe('https://example.com/webhook');
    });

    it('should reject invalid URL', () => {
      expect(() => requireURL('not-a-url', 'field')).toThrow('Validation');
    });
  });

  describe('requireStringArray', () => {
    it('should accept valid string array', () => {
      expect(requireStringArray(['a', 'b'], 'field')).toEqual(['a', 'b']);
    });

    it('should reject empty array', () => {
      expect(() => requireStringArray([], 'field')).toThrow('Validation');
    });

    it('should reject non-array', () => {
      expect(() => requireStringArray('not-array' as any, 'field')).toThrow('Validation');
    });
  });
});

describe('Database', () => {
  it('should connect to PostgreSQL', async () => {
    const result = await pool.query('SELECT 1 as value');
    expect(result.rows[0].value).toBe(1);
  });

  it('should have users table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have teams table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'teams'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have projects table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'projects'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have issues table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'issues'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have api_keys table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'api_keys'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have webhooks table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'webhooks'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have session table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'session'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have team_memberships table', async () => {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_memberships'"
    );
    expect(result.rows.length).toBe(1);
  });

  it('should have correct columns on issues table', async () => {
    const result = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'issues' ORDER BY ordinal_position"
    );
    const columns = result.rows.map((r: any) => r.column_name);
    expect(columns).toContain('id');
    expect(columns).toContain('title');
    expect(columns).toContain('description');
    expect(columns).toContain('state');
    expect(columns).toContain('priority');
    expect(columns).toContain('assignee_id');
    expect(columns).toContain('project_id');
    expect(columns).toContain('creator_id');
    expect(columns).toContain('created_at');
    expect(columns).toContain('updated_at');
  });

  it('should be able to insert and query a user', async () => {
    // Clean up any test data first
    await pool.query("DELETE FROM users WHERE email = 'test@example.com'");
    
    const result = await pool.query(
      "INSERT INTO users (email, name) VALUES ('test@example.com', 'Test User') RETURNING *"
    );
    expect(result.rows[0].email).toBe('test@example.com');
    expect(result.rows[0].name).toBe('Test User');
    expect(result.rows[0].id).toBeDefined();

    // Clean up
    await pool.query("DELETE FROM users WHERE email = 'test@example.com'");
  });

  it('should enforce state check constraint on issues', async () => {
    // First create a user and project for the FK constraints
    await pool.query("DELETE FROM users WHERE email = 'constraint-test@example.com'");
    const user = await pool.query(
      "INSERT INTO users (email, name) VALUES ('constraint-test@example.com', 'Constraint Test') RETURNING id"
    );
    const project = await pool.query(
      "INSERT INTO projects (name, slug, owner_id) VALUES ('Constraint Test', 'constraint-test', $1) RETURNING id",
      [user.rows[0].id]
    );

    // Try to insert with invalid state
    await expect(
      pool.query(
        "INSERT INTO issues (title, state, project_id, creator_id) VALUES ('test', 'invalid_state', $1, $2)",
        [project.rows[0].id, user.rows[0].id]
      )
    ).rejects.toThrow();

    // Clean up
    await pool.query("DELETE FROM projects WHERE id = $1", [project.rows[0].id]);
    await pool.query("DELETE FROM users WHERE id = $1", [user.rows[0].id]);
  });
});

describe('App Module', () => {
  it('should export an Express app', async () => {
    // We import the app module to verify it loads without errors
    // Note: we set DATABASE_URL env var so the pool connects
    const { default: app } = await import('../src/app');
    expect(app).toBeDefined();
    expect(typeof app.listen).toBe('function');
    expect(typeof app.use).toBe('function');
  });
});
