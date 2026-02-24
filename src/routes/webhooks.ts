import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireString, requireURL, requireStringArray, requireUUID } from '../utils/validate';
import { randomBytes } from 'crypto';

const router = Router();

const VALID_EVENTS = ['issue.created', 'issue.updated', 'issue.state_changed', 'issue.assigned'];

// POST /api/projects/:projectId/webhooks
router.post('/:projectId/webhooks', async (req: Request, res: Response) => {
  const projectId = requireUUID(req.params.projectId, 'projectId');
  const url = requireURL(req.body.url, 'url');
  const events = requireStringArray(req.body.events, 'events');
  
  // Validate event types
  for (const event of events) {
    if (!VALID_EVENTS.includes(event)) {
      res.status(400).json({ error: `Validation: Invalid event type: ${event}. Must be one of: ${VALID_EVENTS.join(', ')}` });
      return;
    }
  }

  // Check project exists
  const project = await pool.query('SELECT id FROM projects WHERE id = $1', [projectId]);
  if (project.rows.length === 0) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const secret = randomBytes(32).toString('hex');

  const result = await pool.query(
    `INSERT INTO webhooks (url, secret, events, project_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, url, events, project_id, active, created_at`,
    [url, secret, events, projectId]
  );

  // Return secret only on creation
  res.status(201).json({
    ...result.rows[0],
    secret,
  });
});

// GET /api/projects/:projectId/webhooks
router.get('/:projectId/webhooks', async (req: Request, res: Response) => {
  const projectId = requireUUID(req.params.projectId, 'projectId');
  
  const result = await pool.query(
    `SELECT id, url, events, project_id, active, created_at 
     FROM webhooks 
     WHERE project_id = $1
     ORDER BY created_at DESC`,
    [projectId]
  );
  res.json(result.rows);
});

export default router;
