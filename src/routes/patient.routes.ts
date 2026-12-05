import { Router } from 'express';
import * as c from '../controllers/patient.controller.js';

export const patientRoutes = Router();
patientRoutes.post('/', c.createPatient);
patientRoutes.get('/:id', c.getPatient);
