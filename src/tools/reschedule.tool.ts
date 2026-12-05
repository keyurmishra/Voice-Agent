import { parseOrThrow, rescheduleToolSchema } from '../utils/validation.js';
import { rescheduleAppointment } from '../services/appointment.service.js';
import type { ToolHandler } from './types.js';

export const rescheduleAppointmentTool: ToolHandler = async (args) => {
  const input = parseOrThrow(rescheduleToolSchema, args);
  const { previous, appointment } = await rescheduleAppointment(input);
  return {
    success: true,
    previousAppointment: previous,
    appointment,
    appointmentId: appointment.appointmentReference,
    message: `Rescheduled. The appointment is now ${appointment.spoken}. New reference ${appointment.appointmentReference.split('').join(' ')}. The old reference ${previous.appointmentReference} is no longer valid.`,
  };
};
