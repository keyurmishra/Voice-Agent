import { CallLog } from '../models/CallLog.js';
import { AppError } from '../utils/errors.js';
import { logger, maskPhone } from '../utils/logger.js';
import { normalizePhone } from '../utils/phone.js';
import { TOOL_INTENTS, toolHandlers } from '../tools/index.js';
import type { ToolContext, ToolResult } from '../tools/types.js';

/** Subset of Vapi's server message we rely on. Everything is optional: we never trust its shape. */
export interface VapiMessage {
  type?: string;
  call?: { id?: string; customer?: { number?: string }; startedAt?: string; endedAt?: string; status?: string };
  customer?: { number?: string };
  toolCallList?: VapiToolCall[];
  toolWithToolCallList?: Array<{ toolCall?: VapiToolCall }>;
  endedReason?: string;
  summary?: string;
  analysis?: { summary?: string };
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
}

export interface VapiToolCall {
  id?: string;
  name?: string;
  arguments?: unknown;
  function?: { name?: string; arguments?: unknown };
}

const SYSTEM_ERROR_MESSAGE =
  'The clinic booking system had a problem and nothing was saved or changed. Do not tell the caller it worked. Apologise and offer to have the clinic team call them back, or a transfer to the receptionist if available.';

function parseArgs(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw ?? {};
}

function contextOf(message: VapiMessage): ToolContext {
  const number = message.call?.customer?.number ?? message.customer?.number;
  return { callId: message.call?.id, callerPhone: normalizePhone(number) ?? undefined };
}

/** Runs one tool and always returns a result object (errors become success:false with a speakable message). */
export async function runTool(name: string, args: unknown, ctx: ToolContext): Promise<ToolResult> {
  const handler = toolHandlers[name];
  if (!handler) return { success: false, error: 'UNKNOWN_TOOL', message: `Unknown tool ${name}.` };
  try {
    return await handler(args, ctx);
  } catch (err) {
    if (err instanceof AppError) {
      return { success: false, error: err.code, message: err.message, ...(err.details ?? {}) };
    }
    logger.error({ err, tool: name, callId: ctx.callId }, 'tool failed');
    return { success: false, error: 'SYSTEM_ERROR', message: SYSTEM_ERROR_MESSAGE };
  }
}

/** Handles a `tool-calls` message and returns Vapi's expected `{ results: [...] }` body. */
export async function handleToolCalls(message: VapiMessage) {
  const ctx = contextOf(message);
  const calls: VapiToolCall[] = message.toolCallList?.length
    ? message.toolCallList
    : (message.toolWithToolCallList ?? []).map((t) => t.toolCall).filter((t): t is VapiToolCall => !!t);

  const results = [];
  for (const call of calls) {
    const name = call.function?.name ?? call.name ?? '';
    const args = parseArgs(call.function?.arguments ?? call.arguments);
    const result = await runTool(name, args, ctx);
    logger.info({ tool: name, callId: ctx.callId, success: result.success, error: result.error }, 'tool call');
    await recordToolUse(ctx, name, result).catch((err) => logger.warn({ err }, 'call log update failed'));
    results.push({ toolCallId: call.id ?? '', name, result: JSON.stringify(result) });
  }
  return { results };
}

async function recordToolUse(ctx: ToolContext, tool: string, result: ToolResult) {
  if (!ctx.callId) return;
  const reference =
    (result.appointmentId as string | undefined) ??
    ((result.appointment as { appointmentReference?: string } | undefined)?.appointmentReference);
  const set: Record<string, unknown> = { intent: TOOL_INTENTS[tool] ?? 'other' };
  if (ctx.callerPhone) set.callerPhone = ctx.callerPhone;
  if (result.success && reference && tool !== 'find_patient_appointments') set.appointmentReference = reference;
  await CallLog.updateOne(
    { callId: ctx.callId },
    { $set: set, $addToSet: { toolsUsed: tool }, $setOnInsert: { callStatus: 'in-progress' } },
    { upsert: true },
  );
}

/** Stores the end-of-call report: status, timing and a short summary. No transcript. */
export async function handleEndOfCallReport(message: VapiMessage) {
  const ctx = contextOf(message);
  if (!ctx.callId) return;
  const summary = (message.analysis?.summary ?? message.summary ?? '').slice(0, 1000);
  const startedAt = message.startedAt ?? message.call?.startedAt;
  const endedAt = message.endedAt ?? message.call?.endedAt;
  await CallLog.updateOne(
    { callId: ctx.callId },
    {
      $set: {
        callStatus: 'ended',
        endedReason: message.endedReason,
        callSummary: summary || undefined,
        callerPhone: ctx.callerPhone,
        startedAt: startedAt ? new Date(startedAt) : undefined,
        endedAt: endedAt ? new Date(endedAt) : undefined,
        durationSeconds: message.durationSeconds,
      },
      $setOnInsert: { intent: 'inquiry' },
    },
    { upsert: true },
  );
  logger.info({ callId: ctx.callId, caller: maskPhone(ctx.callerPhone), endedReason: message.endedReason }, 'call ended');
}

export async function handleStatusUpdate(message: VapiMessage) {
  const ctx = contextOf(message);
  if (!ctx.callId || !message.call?.status) return;
  await CallLog.updateOne(
    { callId: ctx.callId },
    { $set: { callStatus: message.call.status, ...(ctx.callerPhone ? { callerPhone: ctx.callerPhone } : {}) } },
    { upsert: true },
  );
}
