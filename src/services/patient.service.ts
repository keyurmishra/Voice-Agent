import { Types } from 'mongoose';
import { Patient, type PatientDoc } from '../models/Patient.js';
import { AppError, isDuplicateKeyError } from '../utils/errors.js';
import { normalizeName, tidyName } from '../utils/name.js';
import { normalizePhone } from '../utils/phone.js';

export interface PatientInput {
  fullName: string;
  phone: string;
  email?: string;
}

export function requirePhone(phone: string): string {
  const normalized = normalizePhone(phone);
  if (!normalized) throw new AppError('INVALID_PHONE', 'That phone number is not valid. Please ask the caller to repeat the full number.');
  return normalized;
}

/** Finds the patient with this phone and name, or creates one. Updates the email if a new one is given. */
export async function findOrCreatePatient(input: PatientInput): Promise<{ patient: PatientDoc; created: boolean }> {
  const phone = requirePhone(input.phone);
  const fullName = tidyName(input.fullName);
  const nameKey = normalizeName(fullName);
  if (nameKey.length < 2) throw new AppError('VALIDATION_ERROR', 'Please ask for the patient\'s full name.');
  const existing = await Patient.findOne({ phone, nameKey });
  if (existing) {
    if (input.email && existing.email !== input.email.toLowerCase()) {
      existing.email = input.email;
      await existing.save();
    }
    return { patient: existing, created: false };
  }
  try {
    const patient = await Patient.create({ fullName, nameKey, phone, email: input.email || undefined });
    return { patient, created: true };
  } catch (err) {
    // Another request created the same patient at the same moment.
    if (isDuplicateKeyError(err)) {
      const again = await Patient.findOne({ phone, nameKey });
      if (again) return { patient: again, created: false };
    }
    throw err;
  }
}

export async function getPatientById(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new AppError('NOT_FOUND', 'Patient not found.', 404);
  const patient = await Patient.findById(id).lean();
  if (!patient) throw new AppError('NOT_FOUND', 'Patient not found.', 404);
  return patient;
}
