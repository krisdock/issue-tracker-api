import { Router, Request, Response } from 'express';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateRequired, validateSlug, validateUUID } from '../lib/validation';

const router = Router();

// GET /api/projects - List projects
router.get('/', authenticate, async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*, json_build_object('id', u.id, 'name', u.name, 'email', u.email) as owner
       FROM projects p
       JOIN users u ON u.id = p.owner_id
       ORDER BY p.created_at DESC`
    );
    res.json({ projects: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// POST /api/projects - Create project
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { name, slug, description } = req.body;

    const reqErr = validateRequired(req.body, ['name', 'slug']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const slugErr = validateSlug(slug);
    if (slugErr) { res.status(400).json({ error: slugErr }); return; }

    const { rows } = await pool.query(
      `INSERT INTO projects (name, slug, description, owner_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name, slug, description || null, req.user!.id]
    );

    res.status(201).json({ project: rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'A project with this slug already exists' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// GET /api/projects/:id - Get project by ID
router.get('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rows } = await pool.query(
      `SELECT p.*, json_build_object('id', u.id, 'name', u.name, 'email', u.email) as owner
       FROM projects p
       JOIN users u ON u.id = p.owner_id
       WHERE p.id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) { res.status(404).json({ error: 'Project not found' }); return; }
    res.json({ project: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch project' });
  }
});

export default router;
