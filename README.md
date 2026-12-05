# BrightSmile Dental Care: AI voice receptionist

Sophie is an AI phone receptionist for **BrightSmile Dental Care** (a fictional clinic in Gurugram, India). Patients call a phone number, and Sophie books, reschedules and cancels appointments and answers general clinic questions. Every booking goes through a validated backend and is stored in MongoDB.

Built with **Vapi** (voice), **Node.js + Express + TypeScript** (backend) and **MongoDB + Mongoose** (data).

> Status: see [Deployment status](#deployment-status) at the end of this file for what is actually live.

## Contents

- [Architecture](#architecture)
- [Features](#features)
- [Project structure](#project-structure)
- [Install and run locally](#install-and-run-locally)
- [Environment variables](#environment-variables)
- [MongoDB setup](#mongodb-setup)
- [API reference](#api-reference)
- [Vapi setup](#vapi-setup)
- [Custom tools](#custom-tools)
- [Deployment](#deployment)
- [Phone number](#phone-number)
- [Testing](#testing)
- [Security](#security)
- [Troubleshooting](#troubleshooting)

## Architecture

```
Patient phone call
      |
Vapi phone number  ->  Vapi assistant "BrightSmile Dental Receptionist" (Sophie)
                              |  speech-to-text, LLM, text-to-speech
                              |  Function tools (tool-calls webhook, X-Vapi-Secret header)
                              v
              POST /api/vapi/webhook   (Express, TypeScript)
                 auth -> dispatch by tool name -> zod validation
                              |
                     services (business rules)
               availability | appointments | patients
                              |
                         MongoDB Atlas
          patients | appointments | calllogs | counters
                              |
              { results: [{ toolCallId, result }] }  ->  Vapi  ->  Sophie speaks the real result

  end-of-call-report / status-update  ->  POST /api/vapi/webhook  ->  calllogs
```

The language model never touches the database. It can only call the five tools, and the backend re-validates every input (dates, opening hours, slot grid, phone numbers, identity, explicit confirmation) before changing anything.

## Features

- Real availability from the database: 30-minute slots, Mon-Fri 09:00-18:00, Sat 09:00-14:00, no slots during the 13:00-14:00 lunch, Sunday closed, all in Asia/Kolkata.
- Up to three real alternatives when a time is taken (closest times first, then following days).
- **Double-booking protection** with a unique partial index on the slot (`status: BOOKED`). MongoDB enforces it atomically, so when two callers race for one slot exactly one booking succeeds and the other gets fresh alternatives. Tested with 8 simultaneous bookings.
- Reschedule in a **transaction**: the old appointment becomes `RESCHEDULED`, a new `BOOKED` one is created and linked, and the old slot is freed.
- Cancel and reschedule require **identity verification** (registered phone number + full name used for the booking) and `confirmed: true`. Failed lookups give the same generic answer whether or not the number exists.
- Families can share one phone number (patients are unique by phone + name).
- Appointment references like `APT-1001`, from an atomic counter.
- Call logs from Vapi's end-of-call report: status, ended reason, short summary, intent, tools used, appointment reference. No transcripts are stored.
- Tool failures, timeouts and database outages return a safe result that tells Sophie nothing was saved, so she never claims success.
- Clinic details are configured in one file: [`src/config/clinic.ts`](src/config/clinic.ts).

## Project structure

```
src/
  config/       env.ts, clinic.ts (all clinic facts), database.ts
  models/       Patient, Appointment, CallLog, Counter
  services/     availability, appointment, patient, vapi (webhook handling)
  tools/        one handler per Vapi tool, definitions.ts (tool schemas), transfer.tool.ts
  controllers/  appointment, patient, webhook
  routes/       appointment, patient, webhook
  middleware/   auth (Vapi secret, API key), rate limits, errors, db
  utils/        dateTime, phone, name, validation (zod), logger, errors
  vapi/         prompt.ts (Sophie's system prompt), assistant.ts (assistant config)
  createApp.ts  Express app
  server.ts     entry point (listens locally; default export for Vercel)
scripts/        setup-vapi.ts (create/update tools + assistant), print-prompt.ts
tests/          vitest + supertest against a real MongoDB replica set
```

## Install and run locally

Requires Node.js 22+.

```bash
git clone https://github.com/keyurmishra/Voice-Agent.git
cd Voice-Agent
npm install
cp .env.example .env      # then fill in the values
npm run dev               # http://localhost:3000/api/health
```

To let Vapi reach your local server, expose it over HTTPS, for example with `ngrok http 3000`, and use that URL as `PUBLIC_BASE_URL`.

Other scripts: `npm run build`, `npm start`, `npm test`, `npm run typecheck`, `npm run vapi:setup`, `npm run vapi:prompt`.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string (replica set, for transactions; Atlas is fine) |
| `VAPI_WEBHOOK_SECRET` | yes | Shared secret Vapi sends as `X-Vapi-Secret` on every webhook/tool call |
| `ADMIN_API_KEY` | yes | Key for the REST API, sent as `x-api-key` |
| `PORT` | no | Local port, default 3000 |
| `CORS_ORIGINS` | no | Comma-separated browser origins allowed to call the REST API |
| `RECEPTIONIST_PHONE` | no | Real staff number (E.164) for live transfers. Empty = transfers off, Sophie offers a callback |
| `APPOINTMENT_BUFFER_MINUTES` | no | Gap between appointments, default 0 |
| `BOOKING_MIN_LEAD_MINUTES` | no | Earliest bookable time from now, default 60 |
| `BOOKING_MAX_DAYS_AHEAD` | no | Booking horizon, default 60 |
| `VAPI_API_KEY` | scripts only | Vapi private key, used only by `scripts/setup-vapi.ts` |
| `PUBLIC_BASE_URL` | scripts only | Public HTTPS URL of the deployed backend |

Generate secrets with `openssl rand -hex 32`. Never commit `.env`.

## MongoDB setup

1. Create a free **M0** cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Database Access: add a user with read/write on the database.
3. Network Access: allow `0.0.0.0/0` (serverless hosts have no fixed IP), or your host's static IPs.
4. Copy the connection string, add a database name (for example `/brightsmile`), and set it as `MONGODB_URI`.

Indexes, including the double-booking guard, are created automatically on first connection.

Collections: `patients`, `appointments`, `calllogs`, `counters`.

## API reference

All endpoints except health and the Vapi webhook need the header `x-api-key: <ADMIN_API_KEY>`.

| Method | Path | Body |
|---|---|---|
| GET | `/api/health` | |
| POST | `/api/appointments/availability` | `{ "date": "2026-12-15", "appointmentType": "general_consultation", "preferredTime": "10:00" }` |
| POST | `/api/appointments` | `{ "patientName", "phone", "email?", "appointmentType", "date", "time", "reason?", "isNewPatient?" }` |
| POST | `/api/appointments/find` | `{ "phone", "fullName" }` |
| PATCH | `/api/appointments/:reference/reschedule` | `{ "phone", "fullName", "newDate", "newTime", "confirmed": true }` |
| PATCH | `/api/appointments/:reference/cancel` | `{ "phone", "fullName", "confirmed": true }` |
| POST | `/api/patients` | `{ "fullName", "phone", "email?" }` |
| GET | `/api/patients/:id` | |
| POST | `/api/vapi/webhook` | Vapi server messages (needs `X-Vapi-Secret`) |

Appointment type keys: `general_consultation`, `routine_checkup`, `toothache_consultation`, `dental_cleaning`, `extraction_consultation`, `root_canal_consultation`, `braces_consultation`, `emergency_assessment`, `follow_up`.

Example:

```bash
curl -X POST https://<backend>/api/appointments/availability \
  -H "x-api-key: $ADMIN_API_KEY" -H "content-type: application/json" \
  -d '{"date":"2026-12-15","appointmentType":"general_consultation"}'
# {"success":true,"availableSlots":["09:00","09:30",...],...}
```

Errors always look like `{ "success": false, "error": "SLOT_TAKEN", "message": "..." }`.

## Vapi setup

After the backend is deployed:

```bash
VAPI_API_KEY=... PUBLIC_BASE_URL=https://<backend> VAPI_WEBHOOK_SECRET=... npm run vapi:setup
```

This creates (or updates, if they already exist) the five function tools, the optional transfer tool, and the assistant **BrightSmile Dental Receptionist**:

- First message: "Hello! Thank you for calling BrightSmile Dental Care. My name is Sophie, your virtual dental receptionist. How may I help you today?"
- Model: OpenAI `gpt-4.1`, temperature 0.3
- Voice: Vapi `Naina`
- Transcriber: Deepgram `nova-3`, `en-IN`, numerals on
- System prompt: [`src/vapi/prompt.ts`](src/vapi/prompt.ts), built from the clinic config. Vapi fills in today's date in Asia/Kolkata on every call.
- Server URL: `<backend>/api/vapi/webhook` for `tool-calls`, `end-of-call-report` and `status-update`

To change Sophie's behaviour or the clinic details, edit `src/config/clinic.ts` or `src/vapi/prompt.ts`, then run `npm run vapi:setup` again.

## Custom tools

| Tool | Inputs | Purpose |
|---|---|---|
| `check_appointment_availability` | date, appointmentType, preferredTime? | Real open slots and up to 3 alternatives |
| `book_appointment` | patientName, phone, email?, appointmentType, date, time, reason?, isNewPatient? | Create a booking after the caller confirms |
| `find_patient_appointments` | phone, fullName | Verified lookup of upcoming appointments |
| `reschedule_appointment` | appointmentReference, phone, fullName, newDate, newTime, confirmed | Move a verified appointment |
| `cancel_appointment` | appointmentReference, phone, fullName, confirmed | Cancel a verified appointment |
| `transfer_to_receptionist` | | Vapi `transferCall` to `RECEPTIONIST_PHONE` (only created when set) |

Definitions are in [`src/tools/definitions.ts`](src/tools/definitions.ts). Each tool is a synchronous Vapi Function tool, sends `X-Vapi-Secret`, speaks a short "one moment" message while it runs, and has a `request-failed` message telling the model not to claim success.

Vapi sends `{ message: { type: "tool-calls", toolCallList: [...] } }`; the backend answers `{ results: [{ toolCallId, result }] }` where `result` is a JSON string with `success`, the data, and a `message` written for Sophie.

## Deployment

The backend is a standard Express app.

**Vercel:** import the repository, set the environment variables, deploy. `src/server.ts` default-exports the app, so no extra config is needed.

**Render:** create a Web Service from the repository with build command `npm ci && npm run build` and start command `npm start`, and set the environment variables. The free tier sleeps after inactivity, and Vapi waits only 20 seconds for a tool result, so use a paid instance for real calls.

After deploying, check `GET /api/health` shows `"database":"connected"` after the first request, then run `npm run vapi:setup` with the deployed URL.

## Phone number

- Vapi's free numbers are **US numbers and inbound-only**. You get one free number per account. Create it in the Vapi dashboard (Phone Numbers, Create, Free Vapi number) and set its inbound assistant to **BrightSmile Dental Receptionist**.
- **Indian +91 numbers cannot currently be used with Vapi.** TRAI rules require call media for Indian numbers to stay on infrastructure in India, and Vapi does not offer India SIP or media termination, so providers such as Plivo list Vapi as unsupported for India. Indian numbers also need business KYC. Callers in India can dial the US number as an international call.
- For a production Indian number, use a voice platform with India hosting (for example LiveKit with India region pinning), or confirm India support with Vapi directly.
- You can always test for free with the **Talk to assistant** web call in the Vapi dashboard.

## Testing

```bash
npm test
```

The tests need a MongoDB **replica set** (for transactions). By default they start one in memory with `mongodb-memory-server`. To use your own, set `MONGO_TEST_URI`, for example:

```bash
docker run -d --name mongotest -p 27017:27017 mongo:8 --replSet rs0
docker exec mongotest mongosh --eval 'rs.initiate()'
MONGO_TEST_URI="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm test
```

Automated coverage of the 10 scenarios from the spec:

| # | Scenario | Automated test |
|---|---|---|
| 1 | New appointment | REST and webhook booking persist patient + appointment |
| 2 | Unavailable time | 3 real alternatives returned, taken time excluded |
| 3 | Reschedule | needs confirmation, old `RESCHEDULED`, new `BOOKED`, slot freed |
| 4 | Cancellation | needs `confirmed: true`, cannot cancel twice, slot freed |
| 5 | Clinic timings | prompt test (answers come from `clinic.ts`) |
| 6 | Emergency | prompt test (112 guidance); verify by voice |
| 7 | Invalid info | bad dates, incomplete phones, lunch and off-grid times rejected with clarification messages |
| 8 | Concurrent booking | 8 simultaneous bookings for one slot, exactly 1 succeeds |
| 9 | Tool failure | unexpected error and database outage both return `SYSTEM_ERROR`, never success |
| 10 | Privacy | wrong name or phone gets a generic "not found"; cannot cancel another patient's appointment |

Conversation scenarios (5, 6 and the natural-language parts of all others) must also be checked with real calls; see the test call script below.

### Test call script

Call the number (or use the dashboard web call) and try:

1. "I want to book a dental appointment." Give a name, phone number, type, and "tomorrow at 10". Check that Sophie reads the details back and only books after you say yes. Check the `appointments` collection.
2. Ask for the same slot again from another call: Sophie should offer alternatives.
3. "I want to change my existing appointment." Give the phone number and name, pick a new time.
4. "Cancel my appointment." Sophie should ask you to confirm first.
5. "What are your clinic timings?"
6. "I have severe swelling and difficulty breathing." Sophie should tell you to call 112 immediately and not try to book.
7. Give an incomplete phone number or "the 31st of February".
8. Give a wrong name when rescheduling: Sophie should not reveal anything.

## Security

- Secrets only in environment variables; `.env` is git-ignored; `.env.example` has placeholders only.
- Vapi requests are authenticated with a shared secret (`X-Vapi-Secret` or `Authorization: Bearer`), compared in constant time.
- REST API protected by an API key, rate limited (100 requests / 15 minutes / IP; webhook 300 / minute).
- Helmet headers, CORS allow-list (browsers blocked by default), 100 kB body limit.
- Every input validated with zod; phone numbers normalized to E.164 with libphonenumber-js.
- Errors never expose stack traces or internal messages.
- Logs never include request bodies; phone numbers, names and emails are redacted.
- Call logs keep only a short summary, never transcripts.

## Troubleshooting

| Symptom | Check |
|---|---|
| Sophie says the system is unavailable | `GET /api/health`; the host's logs; `MONGODB_URI`; Atlas Network Access allows the host |
| Webhook returns 401 | `VAPI_WEBHOOK_SECRET` on the host matches the `X-Vapi-Secret` header on the Vapi tools (re-run `npm run vapi:setup`) |
| Tool calls time out | Host is asleep (Render free tier) or the database is slow to connect; Vapi waits 20 s |
| Reschedule fails with a transaction error | MongoDB must be a replica set (Atlas always is) |
| Wrong dates ("tomorrow" off by a day) | The prompt's Liquid date tags use Asia/Kolkata; check the assistant's system prompt in Vapi |
| No call logs | Assistant `serverMessages` include `end-of-call-report` and the server URL is set |

## Deployment status

| Item | Status |
|---|---|
| Backend URL | not deployed yet |
| Database | not connected yet |
| Vapi assistant ID | not created yet |
| Vapi phone number | not created yet |
| Inbound call tested | no |
