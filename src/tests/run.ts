import pool from '../db/pool';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ ${message}`);
    failed++;
  }
}

async function testDatabaseConnection(): Promise<void> {
  console.log('\n📦 Database Connection Tests');
  try {
    const result = await pool.query('SELECT 1 as value');
    assert(result.rows[0].value === 1, 'Can connect to database');
  } catch (err) {
    assert(false, `Can connect to database: ${err}`);
  }
}

async function testTablesExist(): Promise<void> {
  console.log('\n📋 Schema Tests');
  const tables = ['users', 'teams', 'team_memberships', 'projects', 'issues', 'api_keys', 'webhooks', 'session', 'migrations'];

  for (const table of tables) {
    try {
      const result = await pool.query(
        `SELECT EXISTS (
          SELECT FROM pg_catalog.pg_tables
          WHERE schemaname = 'public' AND tablename = $1
        )`,
        [table]
      );
      assert(result.rows[0].exists, `Table '${table}' exists`);
    } catch (err) {
      assert(false, `Table '${table}' exists: ${err}`);
    }
  }
}

async function testExpressApp(): Promise<void> {
  console.log('\n🚀 Express App Tests');

  // Import dynamically to avoid starting the server
  process.env.NODE_ENV = 'test';
  const { app } = await import('../index');

  // Test that app is an express application
  assert(typeof app === 'function', 'Express app exports correctly');
  assert(typeof app.listen === 'function', 'Express app has listen method');

  // Use node's built-in http to test routes
  const http = await import('http');
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    assert(false, 'Server started on a port');
    server.close();
    return;
  }
  assert(true, 'Server started on a port');

  const baseUrl = `http://localhost:${address.port}`;

  // Test health endpoint
  try {
    const res = await fetch(`${baseUrl}/health`);
    const data = await res.json() as { status: string };
    assert(res.status === 200, 'GET /health returns 200');
    assert(data.status === 'ok', 'GET /health returns { status: "ok" }');
  } catch (err) {
    assert(false, `GET /health: ${err}`);
  }

  // Test that protected routes require auth
  try {
    const res = await fetch(`${baseUrl}/api/issues`);
    assert(res.status === 401, 'GET /api/issues returns 401 without auth');
  } catch (err) {
    assert(false, `GET /api/issues auth check: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/projects`);
    assert(res.status === 401, 'GET /api/projects returns 401 without auth');
  } catch (err) {
    assert(false, `GET /api/projects auth check: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/teams`);
    assert(res.status === 401, 'GET /api/teams returns 401 without auth');
  } catch (err) {
    assert(false, `GET /api/teams auth check: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/users/me`);
    assert(res.status === 401, 'GET /api/users/me returns 401 without auth');
  } catch (err) {
    assert(false, `GET /api/users/me auth check: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/keys`);
    assert(res.status === 401, 'GET /api/keys returns 401 without auth');
  } catch (err) {
    assert(false, `GET /api/keys auth check: ${err}`);
  }

  // Test API key auth flow
  console.log('\n🔑 API Key Auth Tests');

  // Create a test user directly in DB
  let testUserId: string;
  try {
    const userResult = await pool.query(
      `INSERT INTO users (email, name, github_id)
       VALUES ('test@example.com', 'Test User', 'test-gh-123')
       ON CONFLICT (github_id) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    testUserId = userResult.rows[0].id;
    assert(true, 'Test user created');
  } catch (err) {
    assert(false, `Test user creation: ${err}`);
    server.close();
    return;
  }

  // Create an API key manually
  const { randomBytes, createHash } = await import('crypto');
  const rawKey = 'tk_' + randomBytes(32).toString('hex');
  const keyHash = createHash('sha256').update(rawKey).digest('hex');
  const prefix = rawKey.substring(0, 8);

  try {
    await pool.query(
      'INSERT INTO api_keys (name, key_hash, prefix, user_id) VALUES ($1, $2, $3, $4)',
      ['Test Key', keyHash, prefix, testUserId]
    );
    assert(true, 'API key inserted into DB');
  } catch (err) {
    assert(false, `API key insertion: ${err}`);
    server.close();
    return;
  }

  // Test auth with API key
  try {
    const res = await fetch(`${baseUrl}/api/projects`, {
      headers: { 'X-API-Key': rawKey },
    });
    assert(res.status === 200, 'GET /api/projects returns 200 with valid API key');
  } catch (err) {
    assert(false, `API key auth: ${err}`);
  }

  // Test invalid API key
  try {
    const res = await fetch(`${baseUrl}/api/projects`, {
      headers: { 'X-API-Key': 'invalid-key' },
    });
    assert(res.status === 401, 'GET /api/projects returns 401 with invalid API key');
  } catch (err) {
    assert(false, `Invalid API key check: ${err}`);
  }

  // Test CRUD: Projects
  console.log('\n📁 Project CRUD Tests');

  let projectId: string;
  try {
    const res = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({
        name: 'Test Project',
        slug: 'test-project',
        description: 'A test project',
      }),
    });
    const data = await res.json() as { id: string; name: string; slug: string };
    assert(res.status === 201, 'POST /api/projects returns 201');
    assert(data.name === 'Test Project', 'Project name is correct');
    assert(data.slug === 'test-project', 'Project slug is correct');
    projectId = data.id;
  } catch (err) {
    assert(false, `Project creation: ${err}`);
    server.close();
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      headers: { 'X-API-Key': rawKey },
    });
    const data = await res.json() as { id: string };
    assert(res.status === 200, 'GET /api/projects/:id returns 200');
    assert(data.id === projectId, 'Project ID matches');
  } catch (err) {
    assert(false, `Project get: ${err}`);
  }

  // Test CRUD: Issues
  console.log('\n🐛 Issue CRUD Tests');

  let issueId: string;
  try {
    const res = await fetch(`${baseUrl}/api/issues`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({
        title: 'Test Issue',
        description: 'A test issue',
        project_id: projectId,
        priority: 'high',
      }),
    });
    const data = await res.json() as { id: string; title: string; state: string; priority: string };
    assert(res.status === 201, 'POST /api/issues returns 201');
    assert(data.title === 'Test Issue', 'Issue title is correct');
    assert(data.state === 'backlog', 'Issue default state is backlog');
    assert(data.priority === 'high', 'Issue priority is correct');
    issueId = data.id;
  } catch (err) {
    assert(false, `Issue creation: ${err}`);
    server.close();
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/api/issues/${issueId}`, {
      headers: { 'X-API-Key': rawKey },
    });
    assert(res.status === 200, 'GET /api/issues/:id returns 200');
  } catch (err) {
    assert(false, `Issue get: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/issues/${issueId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({
        state: 'in_progress',
        title: 'Updated Issue',
      }),
    });
    const data = await res.json() as { state: string; title: string };
    assert(res.status === 200, 'PATCH /api/issues/:id returns 200');
    assert(data.state === 'in_progress', 'Issue state updated');
    assert(data.title === 'Updated Issue', 'Issue title updated');
  } catch (err) {
    assert(false, `Issue update: ${err}`);
  }

  // Test issue list with filters
  try {
    const res = await fetch(`${baseUrl}/api/issues?project=${projectId}`, {
      headers: { 'X-API-Key': rawKey },
    });
    const data = await res.json() as Array<{ id: string }>;
    assert(res.status === 200, 'GET /api/issues?project= returns 200');
    assert(Array.isArray(data) && data.length > 0, 'Issue list returns results');
  } catch (err) {
    assert(false, `Issue list: ${err}`);
  }

  // Test input validation
  console.log('\n✅ Validation Tests');

  try {
    const res = await fetch(`${baseUrl}/api/issues`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({}),
    });
    assert(res.status === 400, 'POST /api/issues without required fields returns 400');
  } catch (err) {
    assert(false, `Validation error test: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/issues`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({
        title: 'Bad State Issue',
        project_id: projectId,
        state: 'invalid_state',
      }),
    });
    assert(res.status === 400, 'Invalid state enum returns 400');
  } catch (err) {
    assert(false, `State validation test: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/issues/not-a-uuid`, {
      headers: { 'X-API-Key': rawKey },
    });
    assert(res.status === 400, 'Invalid UUID returns 400');
  } catch (err) {
    assert(false, `UUID validation test: ${err}`);
  }

  // Test Teams CRUD
  console.log('\n👥 Team CRUD Tests');

  let teamId: string;
  try {
    const res = await fetch(`${baseUrl}/api/teams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({ name: 'Test Team', slug: 'test-team' }),
    });
    const data = await res.json() as { id: string; name: string };
    assert(res.status === 201, 'POST /api/teams returns 201');
    assert(data.name === 'Test Team', 'Team name is correct');
    teamId = data.id;
  } catch (err) {
    assert(false, `Team creation: ${err}`);
    server.close();
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/api/teams`, {
      headers: { 'X-API-Key': rawKey },
    });
    const data = await res.json() as Array<{ id: string }>;
    assert(res.status === 200, 'GET /api/teams returns 200');
    assert(Array.isArray(data) && data.length > 0, 'Team list returns results');
  } catch (err) {
    assert(false, `Team list: ${err}`);
  }

  // Test Users endpoint
  console.log('\n👤 User Tests');

  try {
    const res = await fetch(`${baseUrl}/api/users/me`, {
      headers: { 'X-API-Key': rawKey },
    });
    const data = await res.json() as { id: string; email: string };
    assert(res.status === 200, 'GET /api/users/me returns 200');
    assert(data.email === 'test@example.com', 'User email is correct');
  } catch (err) {
    assert(false, `Users/me: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/users/${testUserId}`, {
      headers: { 'X-API-Key': rawKey },
    });
    assert(res.status === 200, 'GET /api/users/:id returns 200');
  } catch (err) {
    assert(false, `Users/:id: ${err}`);
  }

  // Test API Keys management endpoint
  console.log('\n🔐 API Keys Management Tests');

  try {
    const res = await fetch(`${baseUrl}/api/keys`, {
      headers: { 'X-API-Key': rawKey },
    });
    const data = await res.json() as Array<{ prefix: string }>;
    assert(res.status === 200, 'GET /api/keys returns 200');
    assert(Array.isArray(data) && data.length > 0, 'Key list returns results');
    assert(data[0].prefix !== undefined, 'Key has prefix field');
  } catch (err) {
    assert(false, `API keys list: ${err}`);
  }

  try {
    const res = await fetch(`${baseUrl}/api/keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': rawKey,
      },
      body: JSON.stringify({ name: 'New Test Key' }),
    });
    const data = await res.json() as { key: string; prefix: string };
    assert(res.status === 201, 'POST /api/keys returns 201');
    assert(typeof data.key === 'string', 'Response includes full key');
    assert(typeof data.prefix === 'string', 'Response includes prefix');
  } catch (err) {
    assert(false, `API key creation: ${err}`);
  }

  // Delete test issue
  try {
    const res = await fetch(`${baseUrl}/api/issues/${issueId}`, {
      method: 'DELETE',
      headers: { 'X-API-Key': rawKey },
    });
    assert(res.status === 204, 'DELETE /api/issues/:id returns 204');
  } catch (err) {
    assert(false, `Issue deletion: ${err}`);
  }

  // Cleanup test data
  try {
    await pool.query('DELETE FROM api_keys WHERE user_id = $1', [testUserId]);
    await pool.query('DELETE FROM team_memberships WHERE user_id = $1', [testUserId]);
    await pool.query('DELETE FROM issues WHERE creator_id = $1', [testUserId]);
    await pool.query('DELETE FROM webhooks WHERE project_id IN (SELECT id FROM projects WHERE owner_id = $1)', [testUserId]);
    await pool.query('DELETE FROM projects WHERE owner_id = $1', [testUserId]);
    await pool.query('DELETE FROM teams WHERE id = $1', [teamId]);
    await pool.query('DELETE FROM users WHERE id = $1', [testUserId]);
    assert(true, 'Test data cleaned up');
  } catch (err) {
    assert(false, `Cleanup: ${err}`);
  }

  server.close();
}

async function runTests(): Promise<void> {
  console.log('🧪 Running Issue Tracker API Tests\n');

  await testDatabaseConnection();
  await testTablesExist();
  await testExpressApp();

  console.log(`\n${'='.repeat(40)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log(`${'='.repeat(40)}\n`);

  await pool.end();

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test runner failed:', err);
  process.exit(1);
});
