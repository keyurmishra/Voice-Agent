import { describe, expect, it } from 'vitest';
import { TOOL_SPECS, buildFunctionTool } from '../src/tools/definitions.js';
import { toolHandlers } from '../src/tools/index.js';
import { buildTransferTool } from '../src/tools/transfer.tool.js';
import { buildAssistant } from '../src/vapi/assistant.js';
import { buildSystemPrompt } from '../src/vapi/prompt.js';

describe('Vapi configuration', () => {
  it('every tool definition has a backend handler and vice versa', () => {
    expect(TOOL_SPECS.map((s) => s.name).sort()).toEqual(Object.keys(toolHandlers).sort());
  });

  it('every required parameter is a declared property', () => {
    for (const spec of TOOL_SPECS) {
      for (const r of spec.parameters.required) expect(spec.parameters.properties).toHaveProperty(r);
    }
  });

  it('function tools post to the webhook with the secret header and a failure message', () => {
    const tool = buildFunctionTool(TOOL_SPECS[0]!, 'https://x.example/api/vapi/webhook', 's3cret');
    expect(tool.server).toMatchObject({ url: 'https://x.example/api/vapi/webhook', headers: { 'X-Vapi-Secret': 's3cret' } });
    expect(tool.messages.map((m) => m.type)).toEqual(['request-start', 'request-failed']);
    expect(tool.async).toBe(false);
  });

  it('transfer tool uses the configured number', () => {
    expect(buildTransferTool('+911244000000').destinations[0]!.number).toBe('+911244000000');
  });

  it('prompt covers the safety-critical rules', () => {
    const p = buildSystemPrompt({ transferEnabled: false });
    expect(p).toContain('1 1 2');
    expect(p).toContain('virtual AI receptionist');
    expect(p).toContain('Never claim a booking');
    expect(p).toContain('{{"now" | date: "%Y-%m-%d", "Asia/Kolkata"}}');
    expect(p).not.toContain('transfer_to_receptionist');
    expect(buildSystemPrompt({ transferEnabled: true })).toContain('transfer_to_receptionist');
  });

  it('assistant uses the required name and greeting', () => {
    const a = buildAssistant({ serverUrl: 'https://x.example/api/vapi/webhook', secret: 's', toolIds: ['t1'], transferEnabled: false });
    expect(a.name).toBe('BrightSmile Dental Receptionist');
    expect(a.firstMessage).toBe(
      'Hello! Thank you for calling BrightSmile Dental Care. My name is Sophie, your virtual dental receptionist. How may I help you today?',
    );
    expect(a.model.toolIds).toEqual(['t1']);
  });
});
