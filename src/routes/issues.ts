import { Router, Request, Response } from 'express';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateRequired, validateEnum, validateUUID } from '../lib/validation';
import { fireWebhooks } from '../lib/webhooks';

const router = Router();

const VALID_STATES = ['backlog', 'todo', 'in_progress', 'done', 'cancelled'];
const VALID_PRIORITIES = ['none', 'urgent', 'high', 'medium', 'low'];

// GET /api/issues - List issues with filters
router.get('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { project, assignee, state, team } = req.query;
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (project) {
      conditions.push(`i.project_id = $${paramIndex++}`);
      params.push(project);
    }
    if (assignee) {
      conditions.push(`i.assignee_id = $${paramIndex++}`);
      params.push(assignee);
    }
    if (state) {
      const err = validateEnum(state as string, VALID_STATES, 'state');
      if (err) { res.status(400).json({ error: err }); return; }
      conditions.push(`i.state = $${paramIndex++}`);
      params.push(state);
    }
    if (team) {
      conditions.push(`i.assignee_id IN (SELECT user_id FROM team_memberships WHERE team_id = $${paramIndex++})`);
      params.push(team);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT i.*, 
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) as creator,
        CASE WHEN a.id IS NOT NULL THEN json_build_object('id', a.id, 'name', a.name, 'email', a.email) ELSE NULL END as assignee
       FROM issues i
       JOIN users u ON u.id = i.creator_id
       LEFT JOIN users a ON a.id = i.assignee_id
       ${where}
       ORDER BY i.created_at DESC`,
      params
    );

    res.json({ issues: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch issues' });
  }
});

// POST /api/issues - Create issue
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { title, description, state, priority, assignee_id, project_id } = req.body;

    const reqErr = validateRequired(req.body, ['title', 'project_id']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const uuidErr = validateUUID(project_id, 'project_id');
    if (uuidErr) { res.status(400).json({ error: uuidErr }); return; }

    if (state) {
      const err = validateEnum(state, VALID_STATES, 'state');
      if (err) { res.status(400).json({ error: err }); return; }
    }
    if (priority) {
      const err = validateEnum(priority, VALID_PRIORITIES, 'priority');
      if (err) { res.status(400).json({ error: err }); return; }
    }
    if (assignee_id) {
      const err = validateUUID(assignee_id, 'assignee_id');
      if (err) { res.status(400).json({ error: err }); return; }
    }

    // Verify project exists
    const { rows: projects } = await pool.query('SELECT id FROM projects WHERE id = $1', [project_id]);
    if (projects.length === 0) { res.status(404).json({ error: 'Project not found' }); return; }

    const { rows } = await pool.query(
      `INSERT INTO issues (title, description, state, priority, assignee_id, project_id, creator_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [title, description || null, state || 'backlog', priority || 'none', assignee_id || null, project_id, req.user!.id]
    );

    fireWebhooks(project_id, 'issue.created', { issue: rows[0] });

    res.status(201).json({ issue: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create issue' });
  }
});

// GET /api/issues/:id - Get single issue
router.get('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rows } = await pool.query(
      `SELECT i.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) as creator,
        CASE WHEN a.id IS NOT NULL THEN json_build_object('id', a.id, 'name', a.name, 'email', a.email) ELSE NULL END as assignee
       FROM issues i
       JOIN users u ON u.id = i.creator_id
       LEFT JOIN users a ON a.id = i.assignee_id
       WHERE i.id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) { res.status(404).json({ error: 'Issue not found' }); return; }
    res.json({ issue: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch issue' });
  }
});

// PATCH /api/issues/:id - Update issue
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rows: existing } = await pool.query('SELECT * FROM issues WHERE id = $1', [req.params.id]);
    if (existing.length === 0) { res.status(404).json({ error: 'Issue not found' }); return; }
    const oldIssue = existing[0];

    const { title, description, state, priority, assignee_id } = req.body;

    if (state) {
      const vErr = validateEnum(state, VALID_STATES, 'state');
      if (vErr) { res.status(400).json({ error: vErr }); return; }
    }
    if (priority) {
      const vErr = validateEnum(priority, VALID_PRIORITIES, 'priority');
      if (vErr) { res.status(400).json({ error: vErr }); return; }
    }
    if (assignee_id) {
      const vErr = validateUUID(assignee_id, 'assignee_id');
      if (vErr) { res.status(400).json({ error: vErr }); return; }
    }

    const updates: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (title !== undefined) { updates.push(`title = $${paramIndex++}`); params.push(title); }
    if (description !== undefined) { updates.push(`description = $${paramIndex++}`); params.push(description); }
    if (state !== undefined) { updates.push(`state = $${paramIndex++}`); params.push(state); }
    if (priority !== undefined) { updates.push(`priority = $${paramIndex++}`); params.push(priority); }
    if (assignee_id !== undefined) { updates.push(`assignee_id = $${paramIndex++}`); params.push(assignee_id || null); }

    if (updates.length === 0) { res.status(400).json({ error: 'No fields to update' }); return; }

    updates.push(`updated_at = NOW()`);

    const { rows } = await pool.query(
      `UPDATE issues SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      [...params, req.params.id]
    );

    const updatedIssue = rows[0];
    fireWebhooks(updatedIssue.project_id, 'issue.updated', { issue: updatedIssue, changes: req.body });

    if (state && state !== oldIssue.state) {
      fireWebhooks(updatedIssue.project_id, 'issue.state_changed', {
        issue: updatedIssue,
        old_state: oldIssue.state,
        new_state: state,
      });
    }

    if (assignee_id !== undefined && assignee_id !== oldIssue.assignee_id) {
      fireWebhooks(updatedIssue.project_id, 'issue.assigned', {
        issue: updatedIssue,
        old_assignee_id: oldIssue.assignee_id,
        new_assignee_id: assignee_id,
      });
    }

    res.json({ issue: updatedIssue });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update issue' });
  }
});

// DELETE /api/issues/:id - Delete issue
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rowCount } = await pool.query('DELETE FROM issues WHERE id = $1', [req.params.id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Issue not found' }); return; }

    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete issue' });
  }
});

export default router;
