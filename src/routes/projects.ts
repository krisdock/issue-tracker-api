import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireString, optionalString } from '../utils/validate';

const router = Router();

// GET /api/projects
router.get('/', async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT p.*, u.name as owner_name 
     FROM projects p 
     JOIN users u ON p.owner_id = u.id
     ORDER BY p.created_at DESC`
  );
  res.json(result.rows);
});

// POST /api/projects
router.post('/', async (req: Request, res: Response) => {
  const name = requireString(req.body.name, 'name', 255);
  const slug = requireString(req.body.slug, 'slug', 255);
  const description = optionalString(req.body.description, 'description');

  // Validate slug format (lowercase, hyphens, numbers)
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/.test(slug)) {
    res.status(400).json({ error: 'Validation: slug must contain only lowercase letters, numbers, and hyphens' });
    return;
  }

  const result = await pool.query(
    `INSERT INTO projects (name, slug, description, owner_id)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [name, slug, description || null, req.userId]
  );

  res.status(201).json(result.rows[0]);
});

// GET /api/projects/:id
router.get('/:id', async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT p.*, u.name as owner_name 
     FROM projects p 
     JOIN users u ON p.owner_id = u.id 
     WHERE p.id = $1`,
    [req.params.id]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  res.json(result.rows[0]);
});

export default router;
