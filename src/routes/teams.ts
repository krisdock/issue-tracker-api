import { Router, Request, Response } from 'express';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateRequired, validateEnum, validateSlug, validateUUID } from '../lib/validation';

const router = Router();

// GET /api/teams - List teams
router.get('/', authenticate, async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.*, 
        (SELECT COUNT(*) FROM team_memberships WHERE team_id = t.id)::int as member_count
       FROM teams t
       ORDER BY t.created_at DESC`
    );
    res.json({ teams: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch teams' });
  }
});

// POST /api/teams - Create team
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { name, slug } = req.body;

    const reqErr = validateRequired(req.body, ['name', 'slug']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const slugErr = validateSlug(slug);
    if (slugErr) { res.status(400).json({ error: slugErr }); return; }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'INSERT INTO teams (name, slug) VALUES ($1, $2) RETURNING *',
        [name, slug]
      );
      await client.query(
        'INSERT INTO team_memberships (user_id, team_id, role) VALUES ($1, $2, $3)',
        [req.user!.id, rows[0].id, 'admin']
      );
      await client.query('COMMIT');
      res.status(201).json({ team: rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'A team with this slug already exists' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to create team' });
  }
});

// POST /api/teams/:id/members - Add member to team
router.post('/:id/members', authenticate, async (req: Request, res: Response) => {
  try {
    const idErr = validateUUID(req.params.id, 'id');
    if (idErr) { res.status(400).json({ error: idErr }); return; }

    const { user_id, role } = req.body;

    const reqErr = validateRequired(req.body, ['user_id']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const uuidErr = validateUUID(user_id, 'user_id');
    if (uuidErr) { res.status(400).json({ error: uuidErr }); return; }

    if (role) {
      const roleErr = validateEnum(role, ['member', 'admin'], 'role');
      if (roleErr) { res.status(400).json({ error: roleErr }); return; }
    }

    const { rows: teams } = await pool.query('SELECT id FROM teams WHERE id = $1', [req.params.id]);
    if (teams.length === 0) { res.status(404).json({ error: 'Team not found' }); return; }

    const { rows: users } = await pool.query('SELECT id FROM users WHERE id = $1', [user_id]);
    if (users.length === 0) { res.status(404).json({ error: 'User not found' }); return; }

    await pool.query(
      `INSERT INTO team_memberships (user_id, team_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, team_id) DO UPDATE SET role = EXCLUDED.role`,
      [user_id, req.params.id, role || 'member']
    );

    res.status(201).json({ message: 'Member added' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add member' });
  }
});

// DELETE /api/teams/:id/members/:userId - Remove member from team
router.delete('/:id/members/:userId', authenticate, async (req: Request, res: Response) => {
  try {
    const idErr = validateUUID(req.params.id, 'id');
    if (idErr) { res.status(400).json({ error: idErr }); return; }

    const userIdErr = validateUUID(req.params.userId, 'userId');
    if (userIdErr) { res.status(400).json({ error: userIdErr }); return; }

    const { rowCount } = await pool.query(
      'DELETE FROM team_memberships WHERE team_id = $1 AND user_id = $2',
      [req.params.id, req.params.userId]
    );

    if (rowCount === 0) { res.status(404).json({ error: 'Membership not found' }); return; }
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to remove member' });
  }
});

export default router;
