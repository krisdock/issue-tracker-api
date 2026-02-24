import { Router, Response, NextFunction } from 'express';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateBody, validateUUID } from '../middleware/validate';

const router = Router();

// GET /api/teams
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('SELECT * FROM teams ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/teams
router.post(
  '/',
  validateBody([
    { field: 'name', required: true, type: 'string', maxLength: 255 },
    { field: 'slug', required: true, type: 'string', maxLength: 255 },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { name, slug } = req.body;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const result = await client.query(
          'INSERT INTO teams (name, slug) VALUES ($1, $2) RETURNING *',
          [name, slug]
        );

        // Add creator as admin
        await client.query(
          'INSERT INTO team_memberships (user_id, team_id, role) VALUES ($1, $2, $3)',
          [req.userId, result.rows[0].id, 'admin']
        );

        await client.query('COMMIT');
        res.status(201).json(result.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === '23505') {
        next(new AppError('Team slug already exists', 409));
      } else {
        next(err);
      }
    }
  }
);

// POST /api/teams/:id/members
router.post(
  '/:id/members',
  validateUUID('id'),
  validateBody([
    { field: 'user_id', required: true, type: 'string' },
    { field: 'role', type: 'string', enum: ['member', 'admin'] },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const teamId = req.params.id;
      const { user_id, role } = req.body;

      // Verify team exists
      const teamCheck = await pool.query('SELECT id FROM teams WHERE id = $1', [teamId]);
      if (teamCheck.rows.length === 0) {
        throw new AppError('Team not found', 404);
      }

      const result = await pool.query(
        `INSERT INTO team_memberships (user_id, team_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, team_id) DO UPDATE SET role = EXCLUDED.role
         RETURNING *`,
        [user_id, teamId, role || 'member']
      );

      res.status(201).json(result.rows[0]);
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/teams/:id/members/:userId
router.delete(
  '/:id/members/:userId',
  validateUUID('id'),
  validateUUID('userId'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await pool.query(
        'DELETE FROM team_memberships WHERE team_id = $1 AND user_id = $2 RETURNING *',
        [req.params.id, req.params.userId]
      );

      if (result.rows.length === 0) {
        throw new AppError('Membership not found', 404);
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

export { router as teamsRouter };
