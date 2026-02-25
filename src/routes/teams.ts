import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateBody, validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';

const router = Router();

// GET /api/teams - List all teams
router.get('/', authenticate, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT id, name, slug, created_at, updated_at FROM teams ORDER BY created_at DESC'
    );
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/teams - Create team
router.post(
  '/',
  authenticate,
  validateBody({
    name: { type: 'string', required: true, maxLength: 200 },
    slug: { type: 'string', required: true, maxLength: 100 },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, slug } = req.body;

      // Check slug uniqueness
      const existing = await query('SELECT id FROM teams WHERE slug = $1', [slug]);
      if (existing.rows.length > 0) {
        throw new AppError('A team with this slug already exists', 409);
      }

      const result = await query(
        `INSERT INTO teams (name, slug) VALUES ($1, $2) RETURNING *`,
        [name, slug]
      );

      const team = result.rows[0];

      // Add creator as admin
      await query(
        `INSERT INTO team_memberships (user_id, team_id, role) VALUES ($1, $2, 'admin')`,
        [req.userId, team.id]
      );

      res.status(201).json({ data: team });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/teams/:id/members - Add member to team
router.post(
  '/:id/members',
  authenticate,
  validateUUID('id'),
  validateBody({
    user_id: { type: 'string', required: true },
    role: { type: 'string', enum: ['member', 'admin'] },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const teamId = req.params.id;
      const { user_id, role } = req.body;

      // Check team exists
      const teamCheck = await query('SELECT id FROM teams WHERE id = $1', [teamId]);
      if (teamCheck.rows.length === 0) {
        throw new AppError('Team not found', 404);
      }

      // Check user exists
      const userCheck = await query('SELECT id FROM users WHERE id = $1', [user_id]);
      if (userCheck.rows.length === 0) {
        throw new AppError('User not found', 404);
      }

      // Check not already a member
      const memberCheck = await query(
        'SELECT user_id FROM team_memberships WHERE user_id = $1 AND team_id = $2',
        [user_id, teamId]
      );
      if (memberCheck.rows.length > 0) {
        throw new AppError('User is already a member of this team', 409);
      }

      await query(
        `INSERT INTO team_memberships (user_id, team_id, role) VALUES ($1, $2, $3)`,
        [user_id, teamId, role || 'member']
      );

      res.status(201).json({ message: 'Member added successfully' });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/teams/:id/members/:userId - Remove member from team
router.delete(
  '/:id/members/:userId',
  authenticate,
  validateUUID('id'),
  validateUUID('userId'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await query(
        'DELETE FROM team_memberships WHERE team_id = $1 AND user_id = $2 RETURNING user_id',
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

export default router;
