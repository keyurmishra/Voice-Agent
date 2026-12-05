import type { Request, Response } from 'express';
import { findOrCreatePatient, getPatientById } from '../services/patient.service.js';
import { parseOrThrow, patientSchema } from '../utils/validation.js';

function view(p: { _id: unknown; fullName: string; phone: string; email?: string | null; createdAt?: Date; updatedAt?: Date }) {
  return { id: String(p._id), fullName: p.fullName, phone: p.phone, email: p.email ?? undefined, createdAt: p.createdAt, updatedAt: p.updatedAt };
}

export async function createPatient(req: Request, res: Response) {
  const input = parseOrThrow(patientSchema, req.body);
  const { patient, created } = await findOrCreatePatient(input);
  res.status(created ? 201 : 200).json({ success: true, created, patient: view(patient) });
}

export async function getPatient(req: Request, res: Response) {
  const patient = await getPatientById(String(req.params.id));
  res.json({ success: true, patient: view(patient) });
}
