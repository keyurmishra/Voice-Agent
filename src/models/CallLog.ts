import { Schema, model } from 'mongoose';

/** One record per call. Holds a short summary only, never the full transcript. */
const callLogSchema = new Schema(
  {
    callId: { type: String, required: true, unique: true },
    callerPhone: { type: String },
    callStatus: { type: String },
    endedReason: { type: String },
    callSummary: { type: String, maxlength: 1000 },
    intent: { type: String },
    toolsUsed: { type: [String], default: [] },
    appointmentReference: { type: String },
    startedAt: { type: Date },
    endedAt: { type: Date },
    durationSeconds: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: true } },
);

export const CallLog = model('CallLog', callLogSchema);
