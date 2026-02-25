import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';

const router = Router();

// GET /api/users/me - Get current user
router.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT id, email, name, avatar_url, github_id, created_at, updated_at FROM users WHERE id = $1',
      [req.userId]
    );
    if (result.rows.length === 0) {
      throw new AppError('User not found', 404);
    }
    res.json({ data: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id - Get user by id
router.get('/:id', authenticate, validateUUID('id'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT id, email, name, avatar_url, github_id, created_at, updated_at FROM users WHERE id = $1',
      [req.params.id]
    );
    if (result.rows.length === 0) {
      throw new AppError('User not found', 404);
    }
    res.json({ data: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;
