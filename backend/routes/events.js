import { Router } from 'express';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { stringify } from 'csv-stringify';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/require-role.js';
import { transitionEvent, updateEvent } from '../services/event-service.js';

const eventFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  venue: z.string().trim().min(1).max(200),
  starts_at: z.string().datetime({ offset: true }),
  capacity: z.number().int().positive(),
};

const createEventSchema = z.object(eventFields).strict();
const updateEventSchema = z.object(eventFields)
  .partial()
  .strict()
  .refine((input) => Object.keys(input).length > 0, 'At least one event field is required');

function normalizeStartsAt(input) {
  if (
    input && typeof input === 'object' && !Array.isArray(input)
    && !Object.hasOwn(input, 'starts_at') && Object.hasOwn(input, 'startsAt')
  ) {
    const { startsAt, ...rest } = input;
    return { ...rest, starts_at: startsAt };
  }
  return input;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

const attendanceColumns = [
  'name',
  'roll_no',
  'branch',
  'year',
  'email',
  'registered',
  'checked_in',
  'check_in_time',
];

function guardCsvFormulaInjection(value) {
  if (value === null || value === undefined) return '';
  const cell = value instanceof Date ? value.toISOString() : String(value);
  return /^[=+\-@]/.test(cell) ? `'${cell}` : cell;
}

export function createEventsRouter({ repository, registrations, redis, qrTokens, realtime }) {
  const router = Router();
  router.use(authenticate);

  router.post('/', requireRole('faculty'), asyncRoute(async (req, res) => {
    const input = createEventSchema.parse(normalizeStartsAt(req.body));
    const event = await repository.createEvent({ ...input, facultyId: req.user.id });
    res.status(201).json(event);
  }));

  router.get('/:id/qr-token', requireRole('faculty'), asyncRoute(async (req, res) => {
    const event = await repository.findById(req.params.id);
    if (!event || event.faculty_id !== req.user.id) {
      throw new AppError(404, 'Event not found');
    }
    if (event.status !== 'LIVE') {
      throw new AppError(409, 'A QR token is available only for a LIVE event.');
    }

    const generated = qrTokens.generate(event.id);
    await redis.set(`qr:${event.id}:${generated.window}`, '1', 'EX', 60);
    res.status(200).json({
      token: generated.token,
      expiresInSeconds: generated.expiresInSeconds,
    });
  }));

  router.post('/:id/register', requireRole('student'), asyncRoute(async (req, res) => {
    const event = await repository.findById(req.params.id);
    if (!event) throw new AppError(404, 'Event not found');
    if (event.status === 'ENDED') {
      throw new AppError(409, 'Cannot register for an ended event.');
    }

    const result = await registrations.registerStudent(event.id, req.user.id);
    if (result.status === 'missing') throw new AppError(404, 'Event not found');
    if (result.status === 'ended') {
      throw new AppError(409, 'Cannot register for an ended event.');
    }
    res.status(200).json({ status: 'registered' });
  }));

  router.get('/:id/dashboard', requireRole('faculty'), asyncRoute(async (req, res) => {
    const ownerCheck = await repository.findById(req.params.id);
    if (!ownerCheck || ownerCheck.faculty_id !== req.user.id) {
      throw new AppError(404, 'Event not found');
    }

    const dashboard = await repository.getDashboardData(req.params.id);
    if (!dashboard) throw new AppError(404, 'Event not found');
    const headcount = await redis.scard(`event:${req.params.id}:checkedin`);
    res.status(200).json({
      event: dashboard.event,
      headcount: Number(headcount),
      checkedIn: dashboard.checkedIn,
      registeredNotArrived: dashboard.registeredNotArrived,
      checkinRate: dashboard.checkinRate,
    });
  }));

  router.get('/:id/export.csv', requireRole('faculty'), asyncRoute(async (req, res) => {
    const event = await repository.findById(req.params.id);
    if (!event || event.faculty_id !== req.user.id) {
      throw new AppError(404, 'Event not found');
    }
    if (event.status !== 'ENDED') {
      throw new AppError(409, 'Attendance can be exported only after the event has ended.');
    }

    const attendance = await repository.streamAttendance(event.id);
    const protectCells = new Transform({
      objectMode: true,
      transform(row, _encoding, callback) {
        const safeRow = {};
        for (const column of attendanceColumns) {
          safeRow[column] = guardCsvFormulaInjection(row[column]);
        }
        callback(null, safeRow);
      },
    });
    const csv = stringify({ header: true, columns: attendanceColumns });

    res.status(200);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${event.id}.csv"`);

    try {
      await pipeline(attendance.stream, protectCells, csv, res);
    } catch (error) {
      attendance.close?.();
      if (res.headersSent) {
        req.log?.error({ err: error, eventId: event.id }, 'Attendance CSV stream failed');
        res.destroy(error);
        return;
      }
      throw error;
    }
  }));

  router.get('/', asyncRoute(async (req, res) => {
    if (req.user.role === 'faculty') {
      return res.status(200).json(await repository.listForFaculty(req.user.id));
    }
    if (req.user.role === 'student') {
      return res.status(200).json(await repository.listForStudents());
    }
    throw new AppError(403, 'Forbidden');
  }));

  router.get('/:id', asyncRoute(async (req, res) => {
    const event = await repository.findById(req.params.id);
    if (!event) throw new AppError(404, 'Event not found');

    if (req.user.role === 'faculty') {
      if (event.faculty_id !== req.user.id) throw new AppError(404, 'Event not found');
    } else if (req.user.role === 'student') {
      if (event.status === 'DRAFT') throw new AppError(404, 'Event not found');
    } else {
      throw new AppError(403, 'Forbidden');
    }

    res.status(200).json(event);
  }));

  router.patch('/:id', requireRole('faculty'), asyncRoute(async (req, res) => {
    const input = updateEventSchema.parse(normalizeStartsAt(req.body));
    const event = await updateEvent(repository, req.params.id, req.user.id, input);
    res.status(200).json(event);
  }));

  router.post('/:id/start', requireRole('faculty'), asyncRoute(async (req, res) => {
    const event = await transitionEvent(repository, req.params.id, req.user.id, 'start');
    try {
      await redis.set(`event:${event.id}:status`, event.status, 'EX', 60);
    } catch (error) {
      req.log?.error({ err: error, eventId: event.id }, 'Unable to cache event status');
    }
    res.status(200).json(event);
  }));

  router.post('/:id/end', requireRole('faculty'), asyncRoute(async (req, res) => {
    const event = await transitionEvent(repository, req.params.id, req.user.id, 'end');
    try {
      realtime.eventEnded(event.id, event.final_count);
    } catch (error) {
      req.log?.error({ err: error, eventId: event.id }, 'Unable to emit event ended update');
    }
    try {
      await redis.set(`event:${event.id}:status`, event.status, 'EX', 60);
    } catch (error) {
      req.log?.error({ err: error, eventId: event.id }, 'Unable to cache event status');
    }
    res.status(200).json(event);
  }));

  return router;
}
