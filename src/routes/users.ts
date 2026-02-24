import { Router, Response, NextFunction } from 'express';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateUUID } from '../middleware/validate';

const router = Router();

// GET /api/users/me
router.get('/me', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
    if (result.rows.length === 0) {
      throw new AppError('User not found', 404);
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id
router.get('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query(
      'SELECT id, email, name, avatar_url, created_at FROM users WHERE id = $1',
      [req.params.id]
    );
    if (result.rows.length === 0) {
      throw new AppError('User not found', 404);
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

export { router as usersRouter };
