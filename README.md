# Issue Tracker API

A project management and issue tracker REST API built with TypeScript, Express, and PostgreSQL.

## Tech Stack

- **Runtime**: Node.js (v24)
- **Language**: TypeScript (strict mode)
- **Framework**: Express 4
- **Database**: PostgreSQL (raw SQL, no ORM)
- **Sessions**: express-session + connect-pg-simple
- **Package Manager**: pnpm
- **Task Runner**: Bolt

## Prerequisites

- [Bolt](https://bolt-docs.dutchie.dev/) installed
- PostgreSQL instance accessible via `DATABASE_URL`
- Environment variables configured in `.env`

## Quick Start

```bash
# Set up environment
cp .env.example .env  # Edit with your values
bolt up               # Installs tools, deps, and compiles TypeScript
bolt migrate          # Applies database migrations
bolt start            # Starts the server on port 3000
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | (required) |
| `SESSION_SECRET` | Secret for signing session cookies | `dev-secret` |
| `GITHUB_CLIENT_ID` | GitHub OAuth app client ID | (required for OAuth) |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth app client secret | (required for OAuth) |
| `GITHUB_CALLBACK_URL` | GitHub OAuth callback URL | `http://localhost:3000/auth/github/callback` |
| `PORT` | Server port | `3000` |

## Bolt Commands

| Command | Description |
|---------|-------------|
| `bolt up` | Install pnpm, dependencies, and compile TypeScript |
| `bolt start` | Start the Express server |
| `bolt test` | Run the test suite |
| `bolt migrate` | Apply pending database migrations |

## Data Model

### Users
- Authenticated via GitHub OAuth
- Fields: id (UUID), email, name, avatar_url, github_id, created_at, updated_at

### Teams
- Groups of users with roles (member/admin)
- Fields: id (UUID), name, slug (unique)
- Join table: team_memberships (user_id, team_id, role)

### Projects
- Container for issues, owned by a user
- Fields: id (UUID), name, slug (unique), description, owner_id

### Issues
- Core entity with state machine and priority levels
- States: backlog, todo, in_progress, done, cancelled
- Priorities: none, urgent, high, medium, low
- Fields: id (UUID), title, description, state, priority, assignee_id, project_id, creator_id

### API Keys
- Token-based authentication alternative to sessions
- Stored as SHA-256 hashes; only prefix (first 8 chars) is retrievable after creation

### Webhooks
- Per-project HTTP callbacks for issue events
- Payloads signed with HMAC-SHA256 (X-Signature header)

## Authentication

The API supports two authentication methods:

### 1. GitHub OAuth (Session-based)
```
GET /auth/github              → Redirects to GitHub
GET /auth/github/callback     → Handles OAuth callback, creates session
POST /auth/logout             → Destroys session
```

### 2. API Key (Header-based)
Include the `X-API-Key` header with your key on every request:
```
X-API-Key: tracker_abc123...
```

All `/api/*` endpoints require authentication via either method.

## API Endpoints

### Projects

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/projects` | List all projects |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/:id` | Get a project by ID |

**Create Project Body:**
```json
{
  "name": "My Project",
  "slug": "my-project",
  "description": "Optional description"
}
```

### Issues

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/issues` | List issues (with filters) |
| POST | `/api/issues` | Create an issue |
| GET | `/api/issues/:id` | Get an issue by ID |
| PATCH | `/api/issues/:id` | Update an issue |
| DELETE | `/api/issues/:id` | Delete an issue |

**Query Parameters for GET /api/issues:**
- `project` - Filter by project ID
- `assignee` - Filter by assignee user ID
- `state` - Filter by state (backlog, todo, in_progress, done, cancelled)
- `team` - Filter by team ID (returns issues assigned to team members)

**Create Issue Body:**
```json
{
  "title": "Bug: login broken",
  "description": "Users can't log in via OAuth",
  "project_id": "uuid",
  "priority": "high",
  "state": "todo",
  "assignee_id": "uuid"
}
```

**Update Issue Body (all fields optional):**
```json
{
  "title": "Updated title",
  "state": "in_progress",
  "priority": "urgent",
  "assignee_id": "uuid"
}
```

### Teams

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/teams` | List all teams |
| POST | `/api/teams` | Create a team |
| POST | `/api/teams/:id/members` | Add a member |
| DELETE | `/api/teams/:id/members/:userId` | Remove a member |

**Create Team Body:**
```json
{
  "name": "Engineering",
  "slug": "engineering"
}
```

**Add Member Body:**
```json
{
  "user_id": "uuid",
  "role": "member"
}
```

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/users/me` | Get current authenticated user |
| GET | `/api/users/:id` | Get a user by ID |

### API Keys

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/keys` | Create a new API key (returns full key once) |
| GET | `/api/keys` | List API keys (prefix only) |
| DELETE | `/api/keys/:id` | Delete an API key |

**Create Key Body:**
```json
{
  "name": "CI/CD Key"
}
```

### Webhooks

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/projects/:projectId/webhooks` | Create a webhook |
| GET | `/api/projects/:projectId/webhooks` | List project webhooks |
| DELETE | `/api/webhooks/:id` | Delete a webhook |

**Create Webhook Body:**
```json
{
  "url": "https://example.com/webhook",
  "events": ["issue.created", "issue.updated", "issue.state_changed", "issue.assigned"]
}
```

## Webhook Events

Webhooks fire asynchronously (non-blocking) for these events:
- `issue.created` - New issue created
- `issue.updated` - Issue fields updated
- `issue.state_changed` - Issue state transitioned
- `issue.assigned` - Issue assigned to a user

**Payload format:**
```json
{
  "event": "issue.created",
  "data": { "issue": { ... } },
  "timestamp": "2025-01-01T00:00:00.000Z"
}
```

**Signature verification:**
Each webhook delivery includes an `X-Signature` header containing an HMAC-SHA256 signature of the payload body, using the webhook's secret as the key.

## Database Migrations

Migrations are raw SQL files in `db/migrations/`, numbered sequentially:
```
db/migrations/001_initial.sql
```

Applied migrations are tracked in the `schema_migrations` table. Run `bolt migrate` to apply pending migrations.

## Project Structure

```
├── bolt.yaml                 # Bolt configuration
├── package.json
├── tsconfig.json
├── .env                      # Environment variables (not committed)
├── db/
│   └── migrations/
│       └── 001_initial.sql   # Database schema
└── src/
    ├── index.ts              # Express app setup and server
    ├── middleware/
    │   ├── auth.ts           # Session + API key authentication
    │   ├── errors.ts         # Error handling middleware
    │   └── validate.ts       # Request validation
    ├── routes/
    │   ├── auth.ts           # GitHub OAuth routes
    │   ├── issues.ts         # Issue CRUD + filters
    │   ├── keys.ts           # API key management
    │   ├── projects.ts       # Project CRUD
    │   ├── teams.ts          # Team + membership management
    │   ├── users.ts          # User endpoints
    │   └── webhooks.ts       # Webhook management
    ├── utils/
    │   ├── db.ts             # PostgreSQL connection pool
    │   └── webhooks.ts       # Async webhook delivery
    ├── scripts/
    │   └── migrate.ts        # Migration runner
    └── tests/
        └── api.test.ts       # Integration test suite (28 tests)
```

## Running Tests

```bash
bolt test
```

Tests use Node.js built-in test runner (`node:test`) and spin up an Express server on a random port. They exercise all endpoints through HTTP requests using a test user authenticated via API key.

## Health Check

```
GET /health
→ { "status": "ok", "timestamp": "..." }
```
