import { AppError } from '../errors/app-error.js';

async function findOwnedEvent(repository, eventId, facultyId) {
  const event = await repository.findById(eventId);
  if (!event || event.faculty_id !== facultyId) {
    throw new AppError(404, 'Event not found');
  }
  return event;
}

export async function updateEvent(repository, eventId, facultyId, updates) {
  const event = await findOwnedEvent(repository, eventId, facultyId);
  if (event.status === 'ENDED') {
    throw new AppError(409, 'Cannot edit an ended event.');
  }

  const updated = await repository.updateEditableEvent(eventId, facultyId, updates);
  if (updated) return updated;

  const latest = await findOwnedEvent(repository, eventId, facultyId);
  if (latest.status === 'ENDED') {
    throw new AppError(409, 'Cannot edit an ended event.');
  }
  throw new AppError(409, 'Event could not be updated; try again.');
}

export async function transitionEvent(repository, eventId, facultyId, action) {
  const transitions = {
    start: { from: 'DRAFT', to: 'LIVE', label: 'start' },
    end: { from: 'LIVE', to: 'ENDED', label: 'end' },
  };
  const transition = transitions[action];
  if (!transition) throw new Error(`Unknown event action: ${action}`);

  const event = await findOwnedEvent(repository, eventId, facultyId);
  if (event.status !== transition.from) {
    throw new AppError(
      409,
      `Cannot ${transition.label} event from ${event.status}; event must be ${transition.from}.`,
    );
  }

  const updated = await repository.transitionStatus(
    eventId,
    facultyId,
    transition.from,
    transition.to,
  );
  if (updated) return updated;

  const latest = await findOwnedEvent(repository, eventId, facultyId);
  throw new AppError(
    409,
    `Cannot ${transition.label} event from ${latest.status}; event must be ${transition.from}.`,
  );
}
