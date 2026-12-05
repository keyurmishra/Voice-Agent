/**
 * Creates or updates the Vapi tools and assistant for this backend. Safe to run again:
 * tools and the assistant are matched by name and updated in place.
 *
 *   VAPI_API_KEY=... PUBLIC_BASE_URL=https://... VAPI_WEBHOOK_SECRET=... npm run vapi:setup
 *
 * It does not buy or create a phone number; see README "Phone number".
 */
import 'dotenv/config';
import { TOOL_SPECS, buildFunctionTool } from '../src/tools/definitions.js';
import { buildTransferTool } from '../src/tools/transfer.tool.js';
import { ASSISTANT_NAME, buildAssistant } from '../src/vapi/assistant.js';

const API = 'https://api.vapi.ai';
const key = process.env.VAPI_API_KEY;
const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');
const secret = process.env.VAPI_WEBHOOK_SECRET;
const receptionist = process.env.RECEPTIONIST_PHONE;
if (!key || !base || !secret) {
  console.error('Set VAPI_API_KEY, PUBLIC_BASE_URL and VAPI_WEBHOOK_SECRET first.');
  process.exit(1);
}
const webhookUrl = `${base}/api/vapi/webhook`;

async function vapi<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

type Tool = { id: string; type: string; function?: { name?: string } };
type Assistant = { id: string; name?: string };

async function upsertTool(body: { type: string; function: { name: string } }, existing: Tool[]): Promise<string> {
  const found = existing.find((t) => t.function?.name === body.function.name);
  if (found) {
    const { type: _type, ...patch } = body; // type cannot be changed on update
    await vapi('PATCH', `/tool/${found.id}`, patch);
    console.log(`updated tool ${body.function.name} (${found.id})`);
    return found.id;
  }
  const created = await vapi<Tool>('POST', '/tool', body);
  console.log(`created tool ${body.function.name} (${created.id})`);
  return created.id;
}

async function main() {
  const tools = await vapi<Tool[]>('GET', '/tool?limit=100');
  const toolIds: string[] = [];
  for (const spec of TOOL_SPECS) toolIds.push(await upsertTool(buildFunctionTool(spec, webhookUrl, secret!), tools));
  if (receptionist) toolIds.push(await upsertTool(buildTransferTool(receptionist), tools));

  const body = buildAssistant({ serverUrl: webhookUrl, secret: secret!, toolIds, transferEnabled: Boolean(receptionist) });
  const assistants = await vapi<Assistant[]>('GET', '/assistant?limit=100');
  const existing = assistants.find((a) => a.name === ASSISTANT_NAME);
  const assistant = existing
    ? await vapi<Assistant>('PATCH', `/assistant/${existing.id}`, body)
    : await vapi<Assistant>('POST', '/assistant', body);
  console.log(`${existing ? 'updated' : 'created'} assistant "${ASSISTANT_NAME}" (${assistant.id})`);
  console.log(`webhook: ${webhookUrl}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
