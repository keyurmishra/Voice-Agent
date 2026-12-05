import { cancelToolSchema, parseOrThrow } from '../utils/validation.js';
import { cancelAppointment } from '../services/appointment.service.js';
import type { ToolHandler } from './types.js';

export const cancelAppointmentTool: ToolHandler = async (args) => {
  const input = parseOrThrow(cancelToolSchema, args);
  const appointment = await cancelAppointment(input);
  return {
    success: true,
    appointment,
    message: `Cancelled. ${appointment.spoken} (reference ${appointment.appointmentReference}) is now cancelled.`,
  };
};
