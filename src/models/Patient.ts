import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const patientSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    /** Normalized name, used with phone to tell family members sharing one phone apart. */
    nameKey: { type: String, required: true },
    /** E.164, for example +919876543210 */
    phone: { type: String, required: true, index: true },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  },
  { timestamps: true },
);

// A family can share one phone number, so the patient is identified by phone + name.
patientSchema.index({ phone: 1, nameKey: 1 }, { unique: true });

export type PatientAttrs = InferSchemaType<typeof patientSchema>;
export type PatientDoc = HydratedDocument<PatientAttrs>;
export const Patient = model('Patient', patientSchema);
