import { Router, Request, Response } from 'express';
import * as crypto from 'crypto';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateRequired, validateUUID, validateUrl } from '../lib/validation';

const router = Router();

const VALID_EVENTS = ['issue.created', 'issue.updated', 'issue.state_changed', 'issue.assigned'];

// POST /api/projects/:projectId/webhooks - Create webhook
router.post('/projects/:projectId/webhooks', authenticate, async (req: Request, res: Response) => {
  try {
    const projErr = validateUUID(req.params.projectId, 'projectId');
    if (projErr) { res.status(400).json({ error: projErr }); return; }

    const { url, events } = req.body;

    const reqErr = validateRequired(req.body, ['url', 'events']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const urlErr = validateUrl(url);
    if (urlErr) { res.status(400).json({ error: urlErr }); return; }

    if (!Array.isArray(events) || events.length === 0) {
      res.status(400).json({ error: 'events must be a non-empty array' });
      return;
    }

    for (const event of events) {
      if (!VALID_EVENTS.includes(event)) {
        res.status(400).json({ error: `Invalid event: ${event}. Valid events: ${VALID_EVENTS.join(', ')}` });
        return;
      }
    }

    const { rows: projects } = await pool.query('SELECT id FROM projects WHERE id = $1', [req.params.projectId]);
    if (projects.length === 0) { res.status(404).json({ error: 'Project not found' }); return; }

    const secret = crypto.randomBytes(32).toString('hex');

    const { rows } = await pool.query(
      `INSERT INTO webhooks (url, secret, events, project_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [url, secret, events, req.params.projectId]
    );

    res.status(201).json({ webhook: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create webhook' });
  }
});

// GET /api/projects/:projectId/webhooks - List webhooks for a project
router.get('/projects/:projectId/webhooks', authenticate, async (req: Request, res: Response) => {
  try {
    const projErr = validateUUID(req.params.projectId, 'projectId');
    if (projErr) { res.status(400).json({ error: projErr }); return; }

    const { rows } = await pool.query(
      'SELECT id, url, events, project_id, active, created_at FROM webhooks WHERE project_id = $1 ORDER BY created_at DESC',
      [req.params.projectId]
    );

    res.json({ webhooks: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch webhooks' });
  }
});

// DELETE /api/webhooks/:id - Delete webhook
router.delete('/webhooks/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rowCount } = await pool.query('DELETE FROM webhooks WHERE id = $1', [req.params.id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Webhook not found' }); return; }

    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete webhook' });
  }
});

export default router;
