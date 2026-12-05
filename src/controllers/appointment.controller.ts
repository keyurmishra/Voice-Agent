import type { Request, Response } from 'express';
import { checkAvailability } from '../services/availability.service.js';
import {
  bookAppointment,
  cancelAppointment,
  findPatientAppointments,
  rescheduleAppointment,
  toView,
} from '../services/appointment.service.js';
import {
  availabilitySchema,
  bookSchema,
  cancelBodySchema,
  findSchema,
  parseOrThrow,
  rescheduleBodySchema,
} from '../utils/validation.js';

export async function availability(req: Request, res: Response) {
  const input = parseOrThrow(availabilitySchema, req.body);
  res.json(await checkAvailability(input));
}

export async function create(req: Request, res: Response) {
  const input = parseOrThrow(bookSchema, req.body);
  const { appointment } = await bookAppointment({ ...input, source: 'api' });
  res.status(201).json({
    success: true,
    message: 'Appointment booked successfully',
    appointmentId: appointment.appointmentReference,
    appointment: toView(appointment),
  });
}

export async function find(req: Request, res: Response) {
  const input = parseOrThrow(findSchema, req.body);
  res.json({ success: true, appointments: await findPatientAppointments(input) });
}

export async function reschedule(req: Request, res: Response) {
  const body = parseOrThrow(rescheduleBodySchema, req.body);
  const result = await rescheduleAppointment({ ...body, appointmentReference: String(req.params.id) });
  res.json({
    success: true,
    message: 'Appointment rescheduled successfully',
    appointmentId: result.appointment.appointmentReference,
    ...result,
  });
}

export async function cancel(req: Request, res: Response) {
  const body = parseOrThrow(cancelBodySchema, req.body);
  const appointment = await cancelAppointment({ ...body, appointmentReference: String(req.params.id) });
  res.json({ success: true, message: 'Appointment cancelled successfully', appointment });
}
