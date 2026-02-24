# Issue Tracker API

## Overview
A project management / issue tracker REST API built with TypeScript, Node.js, Express 5, and PostgreSQL.

## Features
- GitHub OAuth authentication
- Session-based auth for browser clients
- API key auth via X-API-Key header
- Full CRUD for issues with state/priority management
- Projects and teams management
- Webhook support with HMAC-SHA256 signatures
- Input validation on all endpoints

## Tech Stack
- **Runtime**: Node.js + TypeScript (strict mode)
- **Framework**: Express 5
- **Database**: PostgreSQL (raw SQL, no ORM)
- **Session Store**: connect-pg-simple
- **Testing**: Vitest
- **Build Tool**: Bolt (Dutchie)

## Prerequisites
- Node.js 24+
- PostgreSQL 16+
- Bolt CLI (`/usr/local/bin/bolt`)

## Setup

```bash
# Initialize environment and install dependencies
bolt up

# Run database migrations
bolt migrate

# Start the server (port 3000)
bolt start

# Run tests
bolt test
```

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| DATABASE_URL | PostgreSQL connection string | - |
| SESSION_SECRET | Secret for session encryption | dev-secret |
| GITHUB_CLIENT_ID | GitHub OAuth app client ID | - |
| GITHUB_CLIENT_SECRET | GitHub OAuth app client secret | - |
| GITHUB_CALLBACK_URL | OAuth callback URL | http://localhost:3000/auth/github/callback |
| PORT | Server port | 3000 |

## API Endpoints

### Authentication

| Method | Path | Description |
|---|---|---|
| GET | /auth/github | Redirect to GitHub OAuth |
| GET | /auth/github/callback | OAuth callback handler |
| POST | /auth/logout | Logout (destroy session) |

All `/api/*` routes require authentication via session cookie or `X-API-Key` header.

### Issues

| Method | Path | Description |
|---|---|---|
| GET | /api/issues | List issues (filterable) |
| POST | /api/issues | Create issue |
| GET | /api/issues/:id | Get issue by ID |
| PATCH | /api/issues/:id | Update issue |
| DELETE | /api/issues/:id | Delete issue |

**Query Parameters for GET /api/issues:**
- `project` - Filter by project ID
- `assignee` - Filter by assignee ID
- `state` - Filter by state (backlog, todo, in_progress, done, cancelled)
- `team` - Filter by team ID (returns issues assigned to team members)

### Projects

| Method | Path | Description |
|---|---|---|
| GET | /api/projects | List all projects |
| POST | /api/projects | Create project |
| GET | /api/projects/:id | Get project by ID |

### Teams

| Method | Path | Description |
|---|---|---|
| GET | /api/teams | List all teams |
| POST | /api/teams | Create team |
| POST | /api/teams/:id/members | Add/update team member |
| DELETE | /api/teams/:id/members/:userId | Remove team member |

### Users

| Method | Path | Description |
|---|---|---|
| GET | /api/users/me | Get current user |
| GET | /api/users/:id | Get user by ID |

### API Keys

| Method | Path | Description |
|---|---|---|
| POST | /api/keys | Create API key (returns full key once) |
| GET | /api/keys | List API keys (prefix only) |
| DELETE | /api/keys/:id | Delete API key |

### Webhooks

| Method | Path | Description |
|---|---|---|
| POST | /api/projects/:projectId/webhooks | Create webhook |
| GET | /api/projects/:projectId/webhooks | List project webhooks |
| DELETE | /api/webhooks/:id | Delete webhook |

## Data Model

### Issue States
`backlog` → `todo` → `in_progress` → `done` | `cancelled`

### Issue Priorities
`none` | `urgent` | `high` | `medium` | `low`

### Team Roles
`member` | `admin`

## Webhook Events

Webhooks fire asynchronously for:
- `issue.created` - New issue created
- `issue.updated` - Issue fields updated
- `issue.state_changed` - Issue state transitioned
- `issue.assigned` - Issue assignee changed

Webhook payloads are signed with HMAC-SHA256. Verify using the `X-Signature` header:

```
signature = HMAC-SHA256(webhook_secret, request_body)
```

## Project Structure

```
├── bolt.yaml              # Bolt configuration
├── tsconfig.json          # TypeScript configuration
├── vitest.config.ts       # Test configuration
├── package.json           # Dependencies
├── db/
│   └── migrations/
│       └── 001_initial.sql    # Database schema
├── src/
│   ├── index.ts               # Entry point
│   ├── app.ts                 # Express app setup
│   ├── db/
│   │   ├── pool.ts            # PostgreSQL connection pool
│   │   └── migrate.ts         # Migration runner
│   ├── middleware/
│   │   ├── authenticate.ts    # Auth middleware (session + API key)
│   │   └── errorHandler.ts    # Error handling middleware
│   ├── routes/
│   │   ├── auth.ts            # GitHub OAuth routes
│   │   ├── issues.ts          # Issues CRUD
│   │   ├── projects.ts        # Projects CRUD
│   │   ├── teams.ts           # Teams management
│   │   ├── users.ts           # User endpoints
│   │   ├── apiKeys.ts         # API key management
│   │   ├── webhooks.ts        # Webhook management
│   │   └── webhookDelete.ts   # Webhook deletion
│   └── utils/
│       ├── validate.ts        # Input validation
│       └── webhooks.ts        # Webhook firing
└── tests/
    └── api.test.ts            # Test suite
```

## Bolt Commands

| Command | Description |
|---|---|
| `bolt up` | Install dependencies and compile TypeScript |
| `bolt start` | Start the API server on port 3000 |
| `bolt test` | Run the test suite |
| `bolt migrate` | Apply pending database migrations |
| `bolt build` | Compile TypeScript |
