import { Router } from 'express';
import * as c from '../controllers/appointment.controller.js';

export const appointmentRoutes = Router();
appointmentRoutes.post('/availability', c.availability);
appointmentRoutes.post('/find', c.find);
appointmentRoutes.post('/', c.create);
appointmentRoutes.patch('/:id/reschedule', c.reschedule);
appointmentRoutes.patch('/:id/cancel', c.cancel);
