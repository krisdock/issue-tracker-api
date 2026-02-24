import { Router, Response, NextFunction } from 'express';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateBody, validateUUID } from '../middleware/validate';

const router = Router();

// GET /api/projects
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('SELECT * FROM projects ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/projects
router.post(
  '/',
  validateBody([
    { field: 'name', required: true, type: 'string', maxLength: 255 },
    { field: 'slug', required: true, type: 'string', maxLength: 255 },
    { field: 'description', type: 'string' },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { name, slug, description } = req.body;

      const result = await pool.query(
        `INSERT INTO projects (name, slug, description, owner_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, slug, description || null, req.userId]
      );

      res.status(201).json(result.rows[0]);
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === '23505') {
        next(new AppError('Project slug already exists', 409));
      } else {
        next(err);
      }
    }
  }
);

// GET /api/projects/:id
router.get('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('SELECT * FROM projects WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Project not found', 404);
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

export { router as projectsRouter };
