/**
 * transfer_to_receptionist uses Vapi's built-in transferCall tool, so the call is handed to a
 * real person by Vapi itself; there is no backend handler. It is only created when
 * RECEPTIONIST_PHONE is set: without a real staff number, Sophie offers a callback instead.
 */
export function buildTransferTool(receptionistPhone: string) {
  return {
    type: 'transferCall',
    function: {
      name: 'transfer_to_receptionist',
      description:
        'Transfer the caller to a human receptionist. Use when the caller asks for a person, for urgent dental problems that need staff, when you cannot answer a clinic question, or when the booking system fails.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    destinations: [
      {
        type: 'number',
        number: receptionistPhone,
        description: 'BrightSmile Dental Care front desk',
        message: 'Please hold while I connect you to our receptionist.',
      },
    ],
  };
}
