import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import * as crypto from 'crypto';
import {
  validateRequired,
  validateEnum,
  validateUUID,
  validateEmail,
  validateSlug,
  validateUrl,
} from '../src/lib/validation';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

after(async () => {
  await pool.end();
});

describe('Database', () => {
  it('should connect to PostgreSQL', async () => {
    const { rows } = await pool.query('SELECT 1 as connected');
    assert.equal(rows[0].connected, 1);
  });

  it('should have users table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'"
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].table_name, 'users');
  });

  it('should have teams table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'teams'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have projects table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'projects'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have issues table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'issues'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have api_keys table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'api_keys'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have webhooks table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'webhooks'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have session table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'session'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have team_memberships table', async () => {
    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_memberships'"
    );
    assert.equal(rows.length, 1);
  });

  it('should have correct columns on issues table', async () => {
    const { rows } = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'issues' ORDER BY ordinal_position"
    );
    const columns = rows.map((r: { column_name: string }) => r.column_name);
    assert.ok(columns.includes('id'));
    assert.ok(columns.includes('title'));
    assert.ok(columns.includes('description'));
    assert.ok(columns.includes('state'));
    assert.ok(columns.includes('priority'));
    assert.ok(columns.includes('assignee_id'));
    assert.ok(columns.includes('project_id'));
    assert.ok(columns.includes('creator_id'));
    assert.ok(columns.includes('created_at'));
    assert.ok(columns.includes('updated_at'));
  });

  it('should enforce issue state constraint', async () => {
    const { rows: users } = await pool.query(
      "INSERT INTO users (email, name) VALUES ('test-constraint@test.com', 'Test') ON CONFLICT (email) DO UPDATE SET name = 'Test' RETURNING id"
    );
    const userId = users[0].id;

    const { rows: projects } = await pool.query(
      "INSERT INTO projects (name, slug, owner_id) VALUES ('Test Project', 'test-constraint-proj', $1) ON CONFLICT (slug) DO UPDATE SET name = 'Test Project' RETURNING id",
      [userId]
    );
    const projectId = projects[0].id;

    await assert.rejects(
      () => pool.query(
        "INSERT INTO issues (title, state, project_id, creator_id) VALUES ('test', 'invalid_state', $1, $2)",
        [projectId, userId]
      ),
      (err: any) => {
        assert.ok(err.message.includes('violates check constraint') || err.message.includes('issues_state_check'));
        return true;
      }
    );

    // Clean up
    await pool.query("DELETE FROM projects WHERE slug = 'test-constraint-proj'");
    await pool.query("DELETE FROM users WHERE email = 'test-constraint@test.com'");
  });
});

describe('Validation helpers', () => {
  it('validateRequired: returns null when all fields present', () => {
    const result = validateRequired({ name: 'test', email: 'a@b.com' }, ['name', 'email']);
    assert.equal(result, null);
  });

  it('validateRequired: returns error for missing field', () => {
    const result = validateRequired({ name: 'test' }, ['name', 'email']);
    assert.ok(result !== null);
    assert.ok(result!.includes('email'));
  });

  it('validateRequired: returns error for empty string', () => {
    const result = validateRequired({ name: '' }, ['name']);
    assert.ok(result !== null);
  });

  it('validateEnum: returns null for valid value', () => {
    assert.equal(validateEnum('todo', ['backlog', 'todo', 'done'], 'state'), null);
  });

  it('validateEnum: returns error for invalid value', () => {
    const result = validateEnum('invalid', ['backlog', 'todo', 'done'], 'state');
    assert.ok(result !== null);
  });

  it('validateUUID: returns null for valid UUID', () => {
    assert.equal(validateUUID('550e8400-e29b-41d4-a716-446655440000', 'id'), null);
  });

  it('validateUUID: returns error for invalid UUID', () => {
    assert.ok(validateUUID('not-a-uuid', 'id') !== null);
  });

  it('validateEmail: returns null for valid email', () => {
    assert.equal(validateEmail('user@example.com'), null);
  });

  it('validateEmail: returns error for invalid email', () => {
    assert.ok(validateEmail('not-an-email') !== null);
  });

  it('validateSlug: returns null for valid slug', () => {
    assert.equal(validateSlug('my-project'), null);
  });

  it('validateSlug: returns error for invalid slug', () => {
    assert.ok(validateSlug('My Project!') !== null);
  });

  it('validateUrl: returns null for valid URL', () => {
    assert.equal(validateUrl('https://example.com/webhook'), null);
  });

  it('validateUrl: returns error for invalid URL', () => {
    assert.ok(validateUrl('not a url') !== null);
  });
});

describe('API Key hashing', () => {
  it('should generate consistent hashes', () => {
    const key = 'tk_test1234567890abcdef';
    const hash1 = crypto.createHash('sha256').update(key).digest('hex');
    const hash2 = crypto.createHash('sha256').update(key).digest('hex');
    assert.equal(hash1, hash2);
  });

  it('should extract correct prefix', () => {
    const key = 'tk_abcdef1234567890';
    const prefix = key.substring(0, 8);
    assert.equal(prefix, 'tk_abcde');
  });

  it('HMAC-SHA256 signature should be deterministic', () => {
    const secret = 'test-secret';
    const body = JSON.stringify({ event: 'issue.created', data: {} });
    const sig1 = crypto.createHmac('sha256', secret).update(body).digest('hex');
    const sig2 = crypto.createHmac('sha256', secret).update(body).digest('hex');
    assert.equal(sig1, sig2);
  });
});

describe('CRUD operations', () => {
  let testUserId: string;
  let testProjectId: string;
  let testIssueId: string;

  it('should create a user', async () => {
    const { rows } = await pool.query(
      "INSERT INTO users (email, name) VALUES ('crud-test@test.com', 'CRUD Test User') RETURNING id"
    );
    testUserId = rows[0].id;
    assert.ok(testUserId);
  });

  it('should create a project', async () => {
    const { rows } = await pool.query(
      "INSERT INTO projects (name, slug, description, owner_id) VALUES ('Test Project', 'crud-test-project', 'A test project', $1) RETURNING id",
      [testUserId]
    );
    testProjectId = rows[0].id;
    assert.ok(testProjectId);
  });

  it('should create an issue', async () => {
    const { rows } = await pool.query(
      "INSERT INTO issues (title, description, state, priority, project_id, creator_id) VALUES ('Test Issue', 'Test description', 'todo', 'high', $1, $2) RETURNING *",
      [testProjectId, testUserId]
    );
    testIssueId = rows[0].id;
    assert.ok(testIssueId);
    assert.equal(rows[0].title, 'Test Issue');
    assert.equal(rows[0].state, 'todo');
    assert.equal(rows[0].priority, 'high');
  });

  it('should update an issue', async () => {
    const { rows } = await pool.query(
      "UPDATE issues SET state = 'in_progress', updated_at = NOW() WHERE id = $1 RETURNING *",
      [testIssueId]
    );
    assert.equal(rows[0].state, 'in_progress');
  });

  it('should assign an issue', async () => {
    const { rows } = await pool.query(
      "UPDATE issues SET assignee_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
      [testUserId, testIssueId]
    );
    assert.equal(rows[0].assignee_id, testUserId);
  });

  it('should query issues by state', async () => {
    const { rows } = await pool.query(
      "SELECT * FROM issues WHERE project_id = $1 AND state = 'in_progress'",
      [testProjectId]
    );
    assert.ok(rows.length > 0);
  });

  it('should delete the issue', async () => {
    const { rowCount } = await pool.query("DELETE FROM issues WHERE id = $1", [testIssueId]);
    assert.equal(rowCount, 1);
  });

  it('should clean up test data', async () => {
    await pool.query("DELETE FROM projects WHERE id = $1", [testProjectId]);
    await pool.query("DELETE FROM users WHERE id = $1", [testUserId]);
  });
});
