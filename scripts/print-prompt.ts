// Prints Sophie's system prompt, built from src/config/clinic.ts.
import { buildSystemPrompt } from '../src/vapi/prompt.js';

console.log(buildSystemPrompt({ transferEnabled: Boolean(process.env.RECEPTIONIST_PHONE) }));
