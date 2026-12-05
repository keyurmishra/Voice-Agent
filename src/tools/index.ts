import { checkAppointmentAvailability } from './availability.tool.js';
import { bookAppointmentTool, findPatientAppointmentsTool } from './booking.tool.js';
import { rescheduleAppointmentTool } from './reschedule.tool.js';
import { cancelAppointmentTool } from './cancellation.tool.js';
import type { ToolHandler } from './types.js';

export const toolHandlers: Record<string, ToolHandler> = {
  check_appointment_availability: checkAppointmentAvailability,
  book_appointment: bookAppointmentTool,
  find_patient_appointments: findPatientAppointmentsTool,
  reschedule_appointment: rescheduleAppointmentTool,
  cancel_appointment: cancelAppointmentTool,
};

export const TOOL_INTENTS: Record<string, string> = {
  check_appointment_availability: 'book',
  book_appointment: 'book',
  find_patient_appointments: 'manage',
  reschedule_appointment: 'reschedule',
  cancel_appointment: 'cancel',
};
