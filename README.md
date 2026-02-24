# Issue Tracker API

A project management and issue tracker REST API built with TypeScript, Express, and PostgreSQL.

## Prerequisites

- Node.js 20+
- PostgreSQL 15+
- pnpm

## Setup

```bash
# Initialize environment
bolt up

# Run database migrations
bolt migrate

# Start the server
bolt start

# Run tests
bolt test
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | required |
| `GITHUB_CLIENT_ID` | GitHub OAuth app client ID | - |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth app client secret | - |
| `GITHUB_CALLBACK_URL` | OAuth callback URL | `http://localhost:3000/auth/github/callback` |
| `SESSION_SECRET` | Session encryption secret | `dev-secret-change-in-production` |
| `PORT` | Server port | `3000` |

## Authentication

The API supports two authentication methods:

### GitHub OAuth
1. Navigate to `GET /auth/github` to start the OAuth flow
2. After callback, a session cookie is set automatically

### API Keys
1. Create an API key via `POST /api/keys` (requires session auth)
2. Use the returned key in the `X-API-Key` header for subsequent requests

## API Endpoints

### Authentication
- `GET /auth/github` — Start GitHub OAuth flow
- `GET /auth/github/callback` — OAuth callback handler

### Issues
- `GET /api/issues` — List issues (query params: `project`, `assignee`, `state`, `team`)
- `POST /api/issues` — Create an issue
- `GET /api/issues/:id` — Get issue by ID
- `PATCH /api/issues/:id` — Update an issue
- `DELETE /api/issues/:id` — Delete an issue

### Projects
- `GET /api/projects` — List all projects
- `POST /api/projects` — Create a project
- `GET /api/projects/:id` — Get project by ID

### Teams
- `GET /api/teams` — List all teams
- `POST /api/teams` — Create a team
- `POST /api/teams/:id/members` — Add a member to a team
- `DELETE /api/teams/:id/members/:userId` — Remove a member from a team

### Users
- `GET /api/users/me` — Get current authenticated user
- `GET /api/users/:id` — Get user by ID

### API Keys
- `POST /api/keys` — Create a new API key (returns full key once)
- `GET /api/keys` — List API keys (shows prefix only)
- `DELETE /api/keys/:id` — Revoke an API key

### Webhooks
- `POST /api/projects/:projectId/webhooks` — Create a webhook
- `GET /api/projects/:projectId/webhooks` — List webhooks for a project
- `DELETE /api/webhooks/:id` — Delete a webhook

## Webhook Events

Webhooks are fired asynchronously for the following events:
- `issue.created` — When a new issue is created
- `issue.updated` — When an issue is modified
- `issue.state_changed` — When an issue's state changes
- `issue.assigned` — When an issue is assigned/reassigned

Each webhook delivery includes:
- JSON payload with `event`, `data`, and `timestamp`
- `X-Signature` header with HMAC-SHA256 signature for verification

## Data Model

### Issue States
`backlog` | `todo` | `in_progress` | `done` | `cancelled`

### Issue Priorities
`none` | `urgent` | `high` | `medium` | `low`

### Team Roles
`member` | `admin`

## Database Migrations

Migrations are stored as numbered SQL files in `db/migrations/`. Run `bolt migrate` to apply pending migrations.

## Project Structure

```
├── bolt.yaml                  # Bolt configuration
├── db/
│   └── migrations/
│       └── 001_initial.sql    # Database schema
├── scripts/
│   └── migrate.ts             # Migration runner
├── src/
│   ├── index.ts               # Express app entry point
│   ├── db.ts                  # Database connection pool
│   ├── lib/
│   │   ├── validation.ts      # Input validation helpers
│   │   └── webhooks.ts        # Webhook delivery
│   ├── middleware/
│   │   ├── auth.ts            # Authentication middleware
│   │   └── errors.ts          # Error handling
│   └── routes/
│       ├── apikeys.ts         # API key management
│       ├── auth.ts            # GitHub OAuth
│       ├── issues.ts          # Issue CRUD
│       ├── projects.ts        # Project CRUD
│       ├── teams.ts           # Team management
│       ├── users.ts           # User endpoints
│       └── webhooks.ts        # Webhook management
├── tests/
│   └── index.test.ts          # Test suite
├── package.json
└── tsconfig.json
```
