import { Router } from 'express';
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

export function createEventsRouter({ repository }) {
  const router = Router();
  router.use(authenticate);

  router.post('/', requireRole('faculty'), asyncRoute(async (req, res) => {
    const input = createEventSchema.parse(normalizeStartsAt(req.body));
    const event = await repository.createEvent({ ...input, facultyId: req.user.id });
    res.status(201).json(event);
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
    res.status(200).json(event);
  }));

  router.post('/:id/end', requireRole('faculty'), asyncRoute(async (req, res) => {
    const event = await transitionEvent(repository, req.params.id, req.user.id, 'end');
    res.status(200).json(event);
  }));

  return router;
}
