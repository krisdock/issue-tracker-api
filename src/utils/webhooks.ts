import pool from '../db/pool';
import { createHmac } from 'crypto';

/**
 * Fire webhooks for a project event. This runs async and does NOT block the request.
 */
export function fireWebhooks(projectId: string, event: string, payload: Record<string, unknown>): void {
  // Fire and forget - don't await
  _fireWebhooks(projectId, event, payload).catch((err) => {
    console.error(`Error firing webhooks for event ${event}:`, err);
  });
}

async function _fireWebhooks(projectId: string, event: string, payload: Record<string, unknown>): Promise<void> {
  const result = await pool.query(
    `SELECT id, url, secret, events FROM webhooks 
     WHERE project_id = $1 AND active = true AND $2 = ANY(events)`,
    [projectId, event]
  );

  const body = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    payload,
  });

  for (const webhook of result.rows) {
    try {
      const signature = createHmac('sha256', webhook.secret)
        .update(body)
        .digest('hex');

      await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Signature': signature,
          'X-Webhook-Event': event,
        },
        body,
        signal: AbortSignal.timeout(10000), // 10 second timeout
      });
    } catch (err) {
      console.error(`Webhook delivery failed for ${webhook.id}:`, err);
    }
  }
}
