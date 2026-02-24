# Issue Tracker API

A project management and issue tracker REST API built with TypeScript, Node.js, Express, and PostgreSQL.

## Prerequisites

- [Bolt](https://bolt-docs.dutchie.dev/) (Dutchie's dev workflow tool)
- PostgreSQL database
- Node.js (managed by Bolt)

## Setup

```bash
# Initialize the environment (installs pnpm, dependencies, compiles TypeScript)
bolt up

# Set up your environment variables
export DATABASE_URL=postgres://user:password@localhost:5432/tracker

# Run database migrations
bolt migrate

# Start the server
bolt start
```

The server runs on port 3000 by default (configurable via `PORT` env var).

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `DATABASE_URL` | PostgreSQL connection string | Yes |
| `SESSION_SECRET` | Secret for session encryption | Yes (production) |
| `GITHUB_CLIENT_ID` | GitHub OAuth app client ID | For OAuth |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth app client secret | For OAuth |
| `GITHUB_CALLBACK_URL` | OAuth callback URL | For OAuth |
| `PORT` | Server port (default: 3000) | No |

## Bolt Commands

| Command | Description |
|---------|-------------|
| `bolt up` | Install dependencies and compile TypeScript |
| `bolt start` | Start the API server |
| `bolt test` | Run the test suite |
| `bolt migrate` | Apply pending database migrations |

## Authentication

The API supports two authentication methods:

### GitHub OAuth

1. `GET /auth/github` — Redirects to GitHub's OAuth authorization page
2. `GET /auth/github/callback` — Handles the OAuth callback, creates/updates the user, and establishes a session

### API Key

Include the `X-API-Key` header with your API key in requests:

```bash
curl -H "X-API-Key: tk_your_api_key_here" http://localhost:3000/api/projects
```

API keys can be created via `POST /api/keys` and are shown in full only once at creation time.

## API Endpoints

### Health Check

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check (no auth required) |

### Issues

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/issues` | List issues (filterable) |
| POST | `/api/issues` | Create an issue |
| GET | `/api/issues/:id` | Get an issue |
| PATCH | `/api/issues/:id` | Update an issue |
| DELETE | `/api/issues/:id` | Delete an issue |

**Query parameters for GET /api/issues:**

| Parameter | Description |
|-----------|-------------|
| `project` | Filter by project ID |
| `assignee` | Filter by assignee user ID |
| `state` | Filter by state (backlog, todo, in_progress, done, cancelled) |
| `team` | Filter by team ID (returns issues assigned to team members) |

**Issue states:** `backlog`, `todo`, `in_progress`, `done`, `cancelled`

**Issue priorities:** `none`, `urgent`, `high`, `medium`, `low`

### Projects

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/projects` | List all projects |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/:id` | Get a project |

### Teams

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/teams` | List all teams |
| POST | `/api/teams` | Create a team |
| POST | `/api/teams/:id/members` | Add/update a team member |
| DELETE | `/api/teams/:id/members/:userId` | Remove a team member |

### Users

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/users/me` | Get current user |
| GET | `/api/users/:id` | Get a user by ID |

### API Keys

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/keys` | Create an API key (returns full key once) |
| GET | `/api/keys` | List API keys (prefix only) |
| DELETE | `/api/keys/:id` | Delete an API key |

### Webhooks

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/projects/:projectId/webhooks` | Create a webhook |
| GET | `/api/projects/:projectId/webhooks` | List project webhooks |
| DELETE | `/api/webhooks/:id` | Delete a webhook |

## Webhook Events

Webhooks fire asynchronously for the following events:

- `issue.created` — When a new issue is created
- `issue.updated` — When an issue is updated
- `issue.state_changed` — When an issue's state changes
- `issue.assigned` — When an issue is assigned/reassigned

Webhook payloads are sent as JSON POST requests with an `X-Signature` header containing an HMAC-SHA256 signature of the payload body using the webhook's secret.

## Data Model

### Users
- `id` (UUID) — Primary key
- `email` (string) — Unique email
- `name` (string) — Display name
- `avatar_url` (string, nullable) — Avatar URL
- `github_id` (string, nullable) — GitHub user ID
- `created_at`, `updated_at` — Timestamps

### Teams
- `id` (UUID) — Primary key
- `name` (string) — Team name
- `slug` (string) — Unique slug

### Team Memberships
- `user_id` (UUID) — References users
- `team_id` (UUID) — References teams
- `role` — "member" or "admin"

### Projects
- `id` (UUID) — Primary key
- `name` (string) — Project name
- `slug` (string) — Unique slug
- `description` (string, nullable)
- `owner_id` (UUID) — References users

### Issues
- `id` (UUID) — Primary key
- `title` (string) — Issue title
- `description` (string, nullable)
- `state` — One of: backlog, todo, in_progress, done, cancelled
- `priority` — One of: none, urgent, high, medium, low
- `assignee_id` (UUID, nullable) — References users
- `project_id` (UUID) — References projects
- `creator_id` (UUID) — References users
- `created_at`, `updated_at` — Timestamps

### API Keys
- `id` (UUID) — Primary key
- `name` (string) — Key name
- `key_hash` (string) — SHA-256 hash of the key
- `prefix` (string) — First 8 characters for identification
- `user_id` (UUID) — References users
- `last_used_at` (timestamp, nullable)

### Webhooks
- `id` (UUID) — Primary key
- `url` (string) — Webhook URL
- `secret` (string) — HMAC signing secret
- `events` (string[]) — Array of event types
- `project_id` (UUID) — References projects
- `active` (boolean) — Whether the webhook is active

## Database Migrations

Migrations are stored in `db/migrations/` as numbered SQL files (e.g., `001_initial.sql`). The migration runner tracks applied migrations in a `migrations` table and applies any pending ones in order.

```bash
bolt migrate
```

## Running Tests

```bash
bolt test
```

The test suite validates:
- Database connectivity
- Schema integrity (all tables exist)
- Express app configuration
- Authentication (session and API key)
- Full CRUD operations for projects, issues, teams
- Input validation
- Error handling
