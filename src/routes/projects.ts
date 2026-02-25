import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateBody, validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';

const router = Router();

// GET /api/projects - List all projects
router.get('/', authenticate, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT id, name, slug, description, owner_id, created_at, updated_at FROM projects ORDER BY created_at DESC'
    );
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/projects - Create project
router.post(
  '/',
  authenticate,
  validateBody({
    name: { type: 'string', required: true, maxLength: 200 },
    slug: { type: 'string', required: true, maxLength: 100 },
    description: { type: 'string', maxLength: 2000 },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, slug, description } = req.body;

      // Check slug uniqueness
      const existing = await query('SELECT id FROM projects WHERE slug = $1', [slug]);
      if (existing.rows.length > 0) {
        throw new AppError('A project with this slug already exists', 409);
      }

      const result = await query(
        `INSERT INTO projects (name, slug, description, owner_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, slug, description || null, req.userId]
      );

      res.status(201).json({ data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/projects/:id - Get single project
router.get('/:id', authenticate, validateUUID('id'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query('SELECT * FROM projects WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Project not found', 404);
    }
    res.json({ data: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;
