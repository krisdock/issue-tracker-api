import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireString, requireEnum, requireUUID } from '../utils/validate';

const router = Router();

// GET /api/teams
router.get('/', async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT t.*, 
            (SELECT COUNT(*) FROM team_memberships tm WHERE tm.team_id = t.id)::int as member_count
     FROM teams t
     ORDER BY t.created_at DESC`
  );
  res.json(result.rows);
});

// POST /api/teams
router.post('/', async (req: Request, res: Response) => {
  const name = requireString(req.body.name, 'name', 255);
  const slug = requireString(req.body.slug, 'slug', 255);

  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/.test(slug)) {
    res.status(400).json({ error: 'Validation: slug must contain only lowercase letters, numbers, and hyphens' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const result = await client.query(
      `INSERT INTO teams (name, slug) VALUES ($1, $2) RETURNING *`,
      [name, slug]
    );
    const team = result.rows[0];

    // Add creator as admin
    await client.query(
      `INSERT INTO team_memberships (user_id, team_id, role) VALUES ($1, $2, 'admin')`,
      [req.userId, team.id]
    );

    await client.query('COMMIT');
    res.status(201).json(team);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// POST /api/teams/:id/members
router.post('/:id/members', async (req: Request, res: Response) => {
  const teamId = requireUUID(req.params.id, 'team id');
  const userId = requireUUID(req.body.user_id, 'user_id');
  const role = requireEnum(req.body.role || 'member', 'role', ['member', 'admin']);

  // Check team exists
  const team = await pool.query('SELECT id FROM teams WHERE id = $1', [teamId]);
  if (team.rows.length === 0) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }

  const result = await pool.query(
    `INSERT INTO team_memberships (user_id, team_id, role)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, team_id) DO UPDATE SET role = EXCLUDED.role
     RETURNING *`,
    [userId, teamId, role]
  );

  res.status(201).json(result.rows[0]);
});

// DELETE /api/teams/:id/members/:userId
router.delete('/:id/members/:userId', async (req: Request, res: Response) => {
  const teamId = requireUUID(req.params.id, 'team id');
  const userId = requireUUID(req.params.userId, 'user id');

  const result = await pool.query(
    'DELETE FROM team_memberships WHERE team_id = $1 AND user_id = $2 RETURNING id',
    [teamId, userId]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Membership not found' });
    return;
  }

  res.json({ message: 'Member removed' });
});

export default router;
