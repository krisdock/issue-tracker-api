import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireString, optionalString, requireEnum, optionalEnum, requireUUID, optionalUUID } from '../utils/validate';
import { fireWebhooks } from '../utils/webhooks';

const STATES = ['backlog', 'todo', 'in_progress', 'done', 'cancelled'] as const;
const PRIORITIES = ['none', 'urgent', 'high', 'medium', 'low'] as const;

const router = Router();

// GET /api/issues?project=&assignee=&state=&team=
router.get('/', async (req: Request, res: Response) => {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (req.query.project) {
    conditions.push(`i.project_id = $${paramIndex++}`);
    params.push(req.query.project);
  }
  if (req.query.assignee) {
    conditions.push(`i.assignee_id = $${paramIndex++}`);
    params.push(req.query.assignee);
  }
  if (req.query.state) {
    conditions.push(`i.state = $${paramIndex++}`);
    params.push(req.query.state);
  }
  if (req.query.team) {
    // Filter by team: issues assigned to any team member
    conditions.push(`i.assignee_id IN (SELECT user_id FROM team_memberships WHERE team_id = $${paramIndex++})`);
    params.push(req.query.team);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  
  const result = await pool.query(
    `SELECT i.*, 
            u_assignee.name as assignee_name,
            u_creator.name as creator_name
     FROM issues i
     LEFT JOIN users u_assignee ON i.assignee_id = u_assignee.id
     LEFT JOIN users u_creator ON i.creator_id = u_creator.id
     ${where}
     ORDER BY i.created_at DESC`,
    params
  );

  res.json(result.rows);
});

// POST /api/issues
router.post('/', async (req: Request, res: Response) => {
  const title = requireString(req.body.title, 'title');
  const description = optionalString(req.body.description, 'description');
  const state = optionalEnum(req.body.state, 'state', [...STATES]) || 'backlog';
  const priority = optionalEnum(req.body.priority, 'priority', [...PRIORITIES]) || 'none';
  const projectId = requireUUID(req.body.project_id, 'project_id');
  const assigneeId = optionalUUID(req.body.assignee_id, 'assignee_id');

  const result = await pool.query(
    `INSERT INTO issues (title, description, state, priority, project_id, assignee_id, creator_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [title, description || null, state, priority, projectId, assigneeId, req.userId]
  );

  const issue = result.rows[0];
  
  // Fire webhook async
  fireWebhooks(projectId, 'issue.created', { issue });

  res.status(201).json(issue);
});

// GET /api/issues/:id
router.get('/:id', async (req: Request, res: Response) => {
  const id = requireUUID(req.params.id, 'id');
  const result = await pool.query(
    `SELECT i.*,
            u_assignee.name as assignee_name,
            u_creator.name as creator_name
     FROM issues i
     LEFT JOIN users u_assignee ON i.assignee_id = u_assignee.id
     LEFT JOIN users u_creator ON i.creator_id = u_creator.id
     WHERE i.id = $1`,
    [id]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Issue not found' });
    return;
  }

  res.json(result.rows[0]);
});

// PATCH /api/issues/:id
router.patch('/:id', async (req: Request, res: Response) => {
  const id = requireUUID(req.params.id, 'id');

  // Fetch current issue first
  const current = await pool.query('SELECT * FROM issues WHERE id = $1', [id]);
  if (current.rows.length === 0) {
    res.status(404).json({ error: 'Issue not found' });
    return;
  }
  const oldIssue = current.rows[0];

  const updates: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (req.body.title !== undefined) {
    const title = requireString(req.body.title, 'title');
    updates.push(`title = $${paramIndex++}`);
    params.push(title);
  }
  if (req.body.description !== undefined) {
    const description = optionalString(req.body.description, 'description');
    updates.push(`description = $${paramIndex++}`);
    params.push(description || null);
  }
  if (req.body.state !== undefined) {
    const state = requireEnum(req.body.state, 'state', [...STATES]);
    updates.push(`state = $${paramIndex++}`);
    params.push(state);
  }
  if (req.body.priority !== undefined) {
    const priority = requireEnum(req.body.priority, 'priority', [...PRIORITIES]);
    updates.push(`priority = $${paramIndex++}`);
    params.push(priority);
  }
  if (req.body.assignee_id !== undefined) {
    const assigneeId = optionalUUID(req.body.assignee_id, 'assignee_id');
    updates.push(`assignee_id = $${paramIndex++}`);
    params.push(assigneeId);
  }

  if (updates.length === 0) {
    res.status(400).json({ error: 'No fields to update' });
    return;
  }

  params.push(id);
  const result = await pool.query(
    `UPDATE issues SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
    params
  );

  const newIssue = result.rows[0];

  // Fire webhooks async
  fireWebhooks(newIssue.project_id, 'issue.updated', { issue: newIssue, previous: oldIssue });
  
  if (oldIssue.state !== newIssue.state) {
    fireWebhooks(newIssue.project_id, 'issue.state_changed', {
      issue: newIssue,
      previous_state: oldIssue.state,
      new_state: newIssue.state,
    });
  }
  
  if (oldIssue.assignee_id !== newIssue.assignee_id) {
    fireWebhooks(newIssue.project_id, 'issue.assigned', {
      issue: newIssue,
      previous_assignee_id: oldIssue.assignee_id,
      new_assignee_id: newIssue.assignee_id,
    });
  }

  res.json(newIssue);
});

// DELETE /api/issues/:id
router.delete('/:id', async (req: Request, res: Response) => {
  const id = requireUUID(req.params.id, 'id');
  const result = await pool.query('DELETE FROM issues WHERE id = $1 RETURNING id', [id]);

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Issue not found' });
    return;
  }

  res.json({ message: 'Issue deleted' });
});

export default router;
