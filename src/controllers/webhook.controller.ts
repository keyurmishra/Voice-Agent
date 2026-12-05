import type { Request, Response } from 'express';
import { connectDatabase } from '../config/database.js';
import { logger } from '../utils/logger.js';
import {
  handleEndOfCallReport,
  handleStatusUpdate,
  handleToolCalls,
  type VapiMessage,
  type VapiToolCall,
} from '../services/vapi.service.js';

const DB_DOWN_RESULT = JSON.stringify({
  success: false,
  error: 'SYSTEM_ERROR',
  message:
    'The clinic booking system is temporarily unavailable. Nothing was booked, changed or cancelled. Do not say it worked. Apologise and offer a callback from the clinic team, or a transfer to the receptionist if available.',
});

/** Single endpoint for every Vapi server message (tool calls, end-of-call reports, status updates). */
export async function vapiWebhook(req: Request, res: Response) {
  const message: VapiMessage = req.body?.message ?? {};
  const type = message.type ?? 'unknown';

  try {
    await connectDatabase();
  } catch (err) {
    logger.error({ err }, 'database unavailable for webhook');
    if (type === 'tool-calls') {
      const calls: VapiToolCall[] = message.toolCallList ?? (message.toolWithToolCallList ?? []).map((t) => t.toolCall ?? {});
      res.json({ results: calls.map((c) => ({ toolCallId: c.id ?? '', result: DB_DOWN_RESULT })) });
      return;
    }
    res.status(503).json({ success: false, error: 'SYSTEM_ERROR', message: 'Database unavailable' });
    return;
  }

  switch (type) {
    case 'tool-calls':
      res.json(await handleToolCalls(message));
      return;
    case 'end-of-call-report':
      await handleEndOfCallReport(message);
      res.json({ success: true });
      return;
    case 'status-update':
      await handleStatusUpdate(message);
      res.json({ success: true });
      return;
    default:
      // Other server messages (transcripts, speech updates, ...) are acknowledged and ignored.
      res.json({ success: true, ignored: type });
  }
}
