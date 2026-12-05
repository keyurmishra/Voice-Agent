import { bookSchema, findSchema, parseOrThrow } from '../utils/validation.js';
import { bookAppointment, findPatientAppointments, toView } from '../services/appointment.service.js';
import type { ToolHandler } from './types.js';

export const bookAppointmentTool: ToolHandler = async (args, ctx) => {
  const input = parseOrThrow(bookSchema, args);
  const { appointment, patient } = await bookAppointment({ ...input, source: 'voice', callId: ctx.callId });
  const view = toView(appointment);
  return {
    success: true,
    appointmentId: view.appointmentReference,
    appointment: view,
    patientName: patient.fullName,
    message: `Booked. ${view.spoken} under the name ${patient.fullName}. Reference ${view.appointmentReference.split('').join(' ')}.`,
  };
};

export const findPatientAppointmentsTool: ToolHandler = async (args) => {
  const input = parseOrThrow(findSchema, args);
  const appointments = await findPatientAppointments(input);
  return {
    success: true,
    appointments,
    message:
      appointments.length === 1
        ? `Found one upcoming appointment: ${appointments[0]!.spoken}, reference ${appointments[0]!.appointmentReference}. Confirm with the caller this is the one.`
        : `Found ${appointments.length} upcoming appointments. Ask which one the caller means.`,
  };
};
