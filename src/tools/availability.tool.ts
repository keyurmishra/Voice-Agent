import { AppError } from '../utils/errors.js';
import { availabilitySchema, parseOrThrow } from '../utils/validation.js';
import { checkAvailability, findAlternatives } from '../services/availability.service.js';
import { spokenDate, spokenTime } from '../utils/dateTime.js';
import type { ToolHandler } from './types.js';

export const checkAppointmentAvailability: ToolHandler = async (args) => {
  const input = parseOrThrow(availabilitySchema, args);
  try {
    return { ...(await checkAvailability(input)) };
  } catch (err) {
    // Closed day or past date: still give the caller real options.
    if (err instanceof AppError && ['CLINIC_CLOSED', 'DATE_IN_PAST'].includes(err.code)) {
      const alternatives = await findAlternatives(input.date, input.preferredTime, 3);
      return {
        success: false,
        error: err.code,
        availableSlots: [],
        alternatives: alternatives.map((a) => ({ ...a, spoken: `${spokenDate(a.date)} at ${spokenTime(a.time)}` })),
        message: `${err.message} Offer these alternatives instead: ${alternatives.map((a) => `${spokenDate(a.date)} at ${spokenTime(a.time)}`).join('; ')}.`,
      };
    }
    throw err;
  }
};
