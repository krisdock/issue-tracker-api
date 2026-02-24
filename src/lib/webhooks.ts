import * as crypto from 'crypto';
import pool from '../db';

interface WebhookPayload {
  event: string;
  data: Record<string, unknown>;
  timestamp: string;
}

export async function fireWebhooks(
  projectId: string,
  event: string,
  data: Record<string, unknown>
): Promise<void> {
  // Don't await - fire and forget
  doFireWebhooks(projectId, event, data).catch(err => {
    console.error('Webhook delivery error:', err);
  });
}

async function doFireWebhooks(
  projectId: string,
  event: string,
  data: Record<string, unknown>
): Promise<void> {
  const { rows: webhooks } = await pool.query(
    `SELECT id, url, secret, events FROM webhooks
     WHERE project_id = $1 AND active = true`,
    [projectId]
  );

  for (const webhook of webhooks) {
    if (!webhook.events.includes(event)) continue;

    const payload: WebhookPayload = {
      event,
      data,
      timestamp: new Date().toISOString(),
    };

    const body = JSON.stringify(payload);
    const signature = crypto
      .createHmac('sha256', webhook.secret)
      .update(body)
      .digest('hex');

    try {
      await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Signature': signature,
        },
        body,
      });
    } catch (err) {
      console.error(`Webhook ${webhook.id} delivery failed:`, err);
    }
  }
}
