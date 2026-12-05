import { APPOINTMENT_TYPES, APPOINTMENT_TYPE_KEYS } from '../config/clinic.js';

/**
 * Vapi Function tool definitions (CreateFunctionToolDTO). scripts/setup-vapi.ts registers these.
 * Every tool posts a `tool-calls` webhook to the same backend URL, which dispatches by name.
 */

const typeDescription = `Appointment category key. One of: ${Object.entries(APPOINTMENT_TYPES)
  .map(([k, v]) => `${k} (${v})`)
  .join(', ')}.`;

const dateProp = (what: string) => ({
  type: 'string',
  description: `${what} as YYYY-MM-DD, resolved from what the caller said using today's date in Asia/Kolkata.`,
});
const timeProp = (what: string) => ({
  type: 'string',
  description: `${what} in 24-hour HH:mm, for example 09:30 or 14:00.`,
});
const phoneProp = {
  type: 'string',
  description: 'Patient phone number with country code if given, for example +919876543210. Indian numbers without +91 are accepted.',
};
const fullNameProp = { type: 'string', description: "Patient's full name exactly as used when the appointment was booked." };
const referenceProp = { type: 'string', description: 'Appointment reference, for example APT-1001, from find_patient_appointments.' };
const confirmedProp = {
  type: 'boolean',
  description: 'Set to true only after reading the details back and the caller has clearly said yes. Otherwise false.',
};

const failedMessage = {
  type: 'request-failed',
  role: 'system',
  content:
    'The clinic system did not respond. Do not tell the caller that anything was booked, changed or cancelled. Apologise, and offer to have the clinic team call them back, or a transfer to the receptionist if available.',
};

export interface ToolSpec {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, unknown>; required: string[] };
  startMessage: string;
}

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: 'check_appointment_availability',
    description:
      'Get the real open appointment slots for a date. Call this before offering or confirming any time, and again if the caller picks a different day. Never assume a slot is free without this tool. If preferredTime is given, the result says whether it is free and lists up to three real alternatives.',
    parameters: {
      type: 'object',
      properties: {
        date: dateProp('Requested day'),
        appointmentType: { type: 'string', enum: APPOINTMENT_TYPE_KEYS, description: typeDescription },
        preferredTime: timeProp('Optional preferred time'),
      },
      required: ['date', 'appointmentType'],
    },
    startMessage: 'Let me check the schedule.',
  },
  {
    name: 'book_appointment',
    description:
      'Create a new appointment. Call only after you have checked availability, read every detail back to the caller, and the caller has explicitly confirmed. Wait for the result: only say the appointment is booked if success is true.',
    parameters: {
      type: 'object',
      properties: {
        patientName: { type: 'string', description: "Patient's full name." },
        phone: phoneProp,
        email: { type: 'string', description: 'Optional email address. Leave out if the caller did not give one.' },
        appointmentType: { type: 'string', enum: APPOINTMENT_TYPE_KEYS, description: typeDescription },
        date: dateProp('Appointment day'),
        time: timeProp('Appointment start time'),
        reason: { type: 'string', description: 'Brief reason for the visit in a few words. No detailed medical history.' },
        isNewPatient: { type: 'boolean', description: 'True if the caller says they are new to the clinic.' },
      },
      required: ['patientName', 'phone', 'appointmentType', 'date', 'time'],
    },
    startMessage: 'One moment while I book that for you.',
  },
  {
    name: 'find_patient_appointments',
    description:
      "Look up the caller's upcoming appointments before rescheduling or cancelling. Needs the registered phone number and the full name used for the booking; both must match. If nothing is found, do not reveal anything about the number; ask the caller to check the details.",
    parameters: {
      type: 'object',
      properties: { phone: phoneProp, fullName: fullNameProp },
      required: ['phone', 'fullName'],
    },
    startMessage: 'Let me look that up.',
  },
  {
    name: 'reschedule_appointment',
    description:
      'Move a verified appointment to a new date and time. First find the appointment, check availability for the new time, read the change back, and get an explicit yes. Then call with confirmed true. Only confirm the change if success is true; the result contains the new reference.',
    parameters: {
      type: 'object',
      properties: {
        appointmentReference: referenceProp,
        phone: phoneProp,
        fullName: fullNameProp,
        newDate: dateProp('New appointment day'),
        newTime: timeProp('New start time'),
        confirmed: confirmedProp,
      },
      required: ['appointmentReference', 'phone', 'fullName', 'newDate', 'newTime', 'confirmed'],
    },
    startMessage: 'One moment while I move that appointment.',
  },
  {
    name: 'cancel_appointment',
    description:
      'Cancel a verified appointment. Only when the caller clearly wants to cancel (not a hypothetical question), after reading the appointment back and asking "Are you sure you want to cancel?" and hearing yes. Only say it is cancelled if success is true.',
    parameters: {
      type: 'object',
      properties: {
        appointmentReference: referenceProp,
        phone: phoneProp,
        fullName: fullNameProp,
        confirmed: confirmedProp,
      },
      required: ['appointmentReference', 'phone', 'fullName', 'confirmed'],
    },
    startMessage: 'One moment.',
  },
];

/** Builds the CreateFunctionToolDTO body for one tool. */
export function buildFunctionTool(spec: ToolSpec, serverUrl: string, secret: string) {
  return {
    type: 'function',
    async: false,
    function: { name: spec.name, description: spec.description, parameters: spec.parameters },
    server: { url: serverUrl, timeoutSeconds: 20, headers: { 'X-Vapi-Secret': secret } },
    messages: [{ type: 'request-start', content: spec.startMessage }, failedMessage],
  };
}
