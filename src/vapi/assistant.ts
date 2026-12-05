import { clinic } from '../config/clinic.js';
import { buildSystemPrompt, FIRST_MESSAGE } from './prompt.js';

export const ASSISTANT_NAME = 'BrightSmile Dental Receptionist';

/** Assistant body for POST/PATCH https://api.vapi.ai/assistant (CreateAssistantDTO). */
export function buildAssistant(opts: { serverUrl: string; secret: string; toolIds: string[]; transferEnabled: boolean }) {
  return {
    name: ASSISTANT_NAME,
    firstMessage: FIRST_MESSAGE,
    firstMessageMode: 'assistant-speaks-first',
    model: {
      provider: 'openai',
      model: 'gpt-4.1',
      temperature: 0.3,
      toolIds: opts.toolIds,
      messages: [{ role: 'system', content: buildSystemPrompt({ transferEnabled: opts.transferEnabled }) }],
    },
    voice: { provider: 'vapi', voiceId: 'Naina' },
    transcriber: {
      provider: 'deepgram',
      model: 'nova-3',
      language: 'en-IN',
      numerals: true,
      keyterm: ['BrightSmile', 'Sophie', 'Gurugram', 'root canal', 'braces'],
    },
    endCallMessage: `Thank you for calling ${clinic.name}. Take care!`,
    maxDurationSeconds: 900,
    server: { url: opts.serverUrl, timeoutSeconds: 20, headers: { 'X-Vapi-Secret': opts.secret } },
    serverMessages: ['end-of-call-report', 'status-update', 'tool-calls'],
    metadata: { project: 'brightsmile-dental-voice-agent' },
  };
}
