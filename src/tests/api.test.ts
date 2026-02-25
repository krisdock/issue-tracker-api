import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { Server } from 'node:http';

let server: Server;

// Helper: insert a test user and get an API key for authentication
async function setupTestUser(): Promise<{ userId: string; apiKey: string }> {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const crypto = await import('crypto');

  // Clean up test data first
  await pool.query("DELETE FROM api_keys WHERE name = 'test-key'");
  await pool.query("DELETE FROM users WHERE github_id = 'test-github-id-12345'");

  // Create a test user
  const userResult = await pool.query(
    `INSERT INTO users (email, name, github_id)
     VALUES ($1, $2, $3)
     RETURNING id`,
    ['test@example.com', 'Test User', 'test-github-id-12345']
  );
  const userId = userResult.rows[0].id;

  // Create an API key
  const rawKey = `tracker_${crypto.randomBytes(32).toString('hex')}`;
  const prefix = rawKey.substring(0, 8);
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

  await pool.query(
    `INSERT INTO api_keys (name, key_hash, prefix, user_id)
     VALUES ($1, $2, $3, $4)`,
    ['test-key', keyHash, prefix, userId]
  );

  await pool.end();
  return { userId, apiKey: rawKey };
}

async function startServer(): Promise<Server> {
  const { app } = await import('../index');
  return new Promise((resolve) => {
    const srv = app.listen(0, () => {
      resolve(srv);
    });
  });
}

function getPort(): number {
  const addr = server.address();
  if (typeof addr === 'object' && addr !== null) {
    return addr.port;
  }
  return 3000;
}

function makeRequest(
  method: string,
  path: string,
  body?: Record<string, unknown>,
  headers?: Record<string, string>
): Promise<{ statusCode: number; body: any }> {
  const port = getPort();
  return new Promise((resolve, reject) => {
    const url = new URL(path, `http://localhost:${port}`);
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...headers,
    };

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed: any;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch {
            parsed = data;
          }
          resolve({ statusCode: res.statusCode || 0, body: parsed });
        });
      }
    );

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

describe('Issue Tracker API', () => {
  let apiKey: string;
  let userId: string;
  let projectId: string;
  let issueId: string;
  let teamId: string;

  before(async () => {
    const setup = await setupTestUser();
    apiKey = setup.apiKey;
    userId = setup.userId;
    server = await startServer();
  });

  describe('Health Check', () => {
    it('GET /health should return ok', async () => {
      const res = await makeRequest('GET', '/health');
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.status, 'ok');
    });
  });

  describe('Authentication', () => {
    it('should reject unauthenticated requests', async () => {
      const res = await makeRequest('GET', '/api/users/me');
      assert.equal(res.statusCode, 401);
    });

    it('should accept API key authentication', async () => {
      const res = await makeRequest('GET', '/api/users/me', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.email, 'test@example.com');
    });

    it('should reject invalid API key', async () => {
      const res = await makeRequest('GET', '/api/users/me', undefined, {
        'X-API-Key': 'invalid-key',
      });
      assert.equal(res.statusCode, 401);
    });
  });

  describe('Projects', () => {
    it('POST /api/projects should create a project', async () => {
      const res = await makeRequest(
        'POST',
        '/api/projects',
        { name: 'Test Project', slug: 'test-project', description: 'A test project' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 201);
      assert.ok(res.body.data.id);
      assert.equal(res.body.data.name, 'Test Project');
      assert.equal(res.body.data.slug, 'test-project');
      projectId = res.body.data.id;
    });

    it('POST /api/projects should reject duplicate slug', async () => {
      const res = await makeRequest(
        'POST',
        '/api/projects',
        { name: 'Another Project', slug: 'test-project' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 409);
    });

    it('GET /api/projects should list projects', async () => {
      const res = await makeRequest('GET', '/api/projects', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
      assert.ok(res.body.data.length > 0);
    });

    it('GET /api/projects/:id should return a project', async () => {
      const res = await makeRequest('GET', `/api/projects/${projectId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.id, projectId);
    });
  });

  describe('Issues', () => {
    it('POST /api/issues should create an issue', async () => {
      const res = await makeRequest(
        'POST',
        '/api/issues',
        {
          title: 'Test Issue',
          description: 'A test issue description',
          project_id: projectId,
          priority: 'high',
        },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 201);
      assert.ok(res.body.data.id);
      assert.equal(res.body.data.title, 'Test Issue');
      assert.equal(res.body.data.state, 'backlog');
      assert.equal(res.body.data.priority, 'high');
      issueId = res.body.data.id;
    });

    it('POST /api/issues should validate required fields', async () => {
      const res = await makeRequest(
        'POST',
        '/api/issues',
        { description: 'Missing title and project_id' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 400);
    });

    it('GET /api/issues should list issues', async () => {
      const res = await makeRequest('GET', '/api/issues', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
    });

    it('GET /api/issues should filter by project', async () => {
      const res = await makeRequest('GET', `/api/issues?project=${projectId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(res.body.data.length > 0);
      for (const issue of res.body.data) {
        assert.equal(issue.project_id, projectId);
      }
    });

    it('GET /api/issues/:id should return an issue', async () => {
      const res = await makeRequest('GET', `/api/issues/${issueId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.id, issueId);
    });

    it('PATCH /api/issues/:id should update an issue', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/issues/${issueId}`,
        { state: 'in_progress', assignee_id: userId },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.state, 'in_progress');
      assert.equal(res.body.data.assignee_id, userId);
    });

    it('PATCH /api/issues/:id should reject invalid state', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/issues/${issueId}`,
        { state: 'invalid_state' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 400);
    });

    it('GET /api/issues/:id should return 400 for invalid UUID', async () => {
      const res = await makeRequest('GET', '/api/issues/not-a-uuid', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 400);
    });
  });

  describe('Teams', () => {
    it('POST /api/teams should create a team', async () => {
      const res = await makeRequest(
        'POST',
        '/api/teams',
        { name: 'Test Team', slug: 'test-team' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 201);
      assert.ok(res.body.data.id);
      assert.equal(res.body.data.name, 'Test Team');
      teamId = res.body.data.id;
    });

    it('GET /api/teams should list teams', async () => {
      const res = await makeRequest('GET', '/api/teams', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
      assert.ok(res.body.data.length > 0);
    });

    it('GET /api/issues?team= should filter issues by team', async () => {
      const res = await makeRequest('GET', `/api/issues?team=${teamId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
    });
  });

  describe('API Keys', () => {
    let newKeyId: string;

    it('POST /api/keys should create an API key', async () => {
      const res = await makeRequest(
        'POST',
        '/api/keys',
        { name: 'My New Key' },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 201);
      assert.ok(res.body.data.key); // Full key returned
      assert.ok(res.body.data.prefix);
      assert.ok(res.body.data.id);
      newKeyId = res.body.data.id;
    });

    it('GET /api/keys should list API keys (prefix only)', async () => {
      const res = await makeRequest('GET', '/api/keys', undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
      // Ensure no full key is exposed
      for (const key of res.body.data) {
        assert.ok(key.prefix);
        assert.equal(key.key, undefined);
        assert.equal(key.key_hash, undefined);
      }
    });

    it('DELETE /api/keys/:id should delete an API key', async () => {
      const res = await makeRequest('DELETE', `/api/keys/${newKeyId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 204);
    });
  });

  describe('Webhooks', () => {
    let webhookId: string;

    it('POST /api/projects/:projectId/webhooks should create a webhook', async () => {
      const res = await makeRequest(
        'POST',
        `/api/projects/${projectId}/webhooks`,
        {
          url: 'https://example.com/webhook',
          events: ['issue.created', 'issue.updated'],
        },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 201);
      assert.ok(res.body.data.id);
      assert.ok(res.body.data.secret); // Secret returned on creation
      webhookId = res.body.data.id;
    });

    it('POST should reject invalid event types', async () => {
      const res = await makeRequest(
        'POST',
        `/api/projects/${projectId}/webhooks`,
        {
          url: 'https://example.com/webhook',
          events: ['invalid.event'],
        },
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 400);
    });

    it('GET /api/projects/:projectId/webhooks should list webhooks', async () => {
      const res = await makeRequest(
        'GET',
        `/api/projects/${projectId}/webhooks`,
        undefined,
        { 'X-API-Key': apiKey }
      );
      assert.equal(res.statusCode, 200);
      assert.ok(Array.isArray(res.body.data));
      assert.ok(res.body.data.length > 0);
      // Secret should not be exposed in list
      for (const wh of res.body.data) {
        assert.equal(wh.secret, undefined);
      }
    });

    it('DELETE /api/webhooks/:id should delete a webhook', async () => {
      const res = await makeRequest('DELETE', `/api/webhooks/${webhookId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 204);
    });
  });

  describe('Issue Deletion', () => {
    it('DELETE /api/issues/:id should delete an issue', async () => {
      const res = await makeRequest('DELETE', `/api/issues/${issueId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 204);
    });

    it('GET /api/issues/:id should return 404 for deleted issue', async () => {
      const res = await makeRequest('GET', `/api/issues/${issueId}`, undefined, {
        'X-API-Key': apiKey,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    // Clean up test data
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pool.query("DELETE FROM webhooks WHERE url = 'https://example.com/webhook'");
    await pool.query("DELETE FROM issues WHERE title = 'Test Issue'");
    await pool.query("DELETE FROM projects WHERE slug = 'test-project'");
    await pool.query("DELETE FROM team_memberships WHERE team_id IN (SELECT id FROM teams WHERE slug = 'test-team')");
    await pool.query("DELETE FROM teams WHERE slug = 'test-team'");
    await pool.query("DELETE FROM api_keys WHERE name = 'test-key' OR name = 'My New Key'");
    await pool.query("DELETE FROM users WHERE github_id = 'test-github-id-12345'");
    await pool.end();
  });
});
