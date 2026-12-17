import { pool } from '../db/pool.js';

const columns = `id, faculty_id, name, description, venue, starts_at, capacity,
  status, created_at, ended_at, final_count`;

export const eventRepository = {
  async createEvent({ facultyId, name, description, venue, starts_at, capacity }) {
    const { rows } = await pool.query(
      `INSERT INTO events (faculty_id, name, description, venue, starts_at, capacity)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${columns}`,
      [facultyId, name, description, venue, starts_at, capacity],
    );
    return rows[0];
  },

  async listForFaculty(facultyId) {
    const { rows } = await pool.query(
      `SELECT ${columns} FROM events WHERE faculty_id = $1 ORDER BY starts_at, created_at`,
      [facultyId],
    );
    return rows;
  },

  async listForStudents() {
    const { rows } = await pool.query(
      `SELECT ${columns} FROM events
       WHERE status = 'LIVE' AND starts_at > now()
       ORDER BY starts_at, created_at`,
    );
    return rows;
  },

  async findById(eventId) {
    const { rows } = await pool.query(
      `SELECT ${columns} FROM events WHERE id = $1`,
      [eventId],
    );
    return rows[0] || null;
  },

  async updateEditableEvent(eventId, facultyId, updates) {
    const fields = {
      name: 'name',
      description: 'description',
      venue: 'venue',
      starts_at: 'starts_at',
      capacity: 'capacity',
    };
    const entries = Object.entries(updates);
    const assignments = entries.map(([field], index) => `${fields[field]} = $${index + 3}`);
    const values = entries.map(([, value]) => value);
    const { rows } = await pool.query(
      `UPDATE events SET ${assignments.join(', ')}
       WHERE id = $1 AND faculty_id = $2 AND status IN ('DRAFT', 'LIVE')
       RETURNING ${columns}`,
      [eventId, facultyId, ...values],
    );
    return rows[0] || null;
  },

  async transitionStatus(eventId, facultyId, fromStatus, toStatus) {
    const { rows } = await pool.query(
      `UPDATE events
       SET status = $4,
           ended_at = CASE WHEN $4 = 'ENDED' THEN now() ELSE ended_at END
       WHERE id = $1 AND faculty_id = $2 AND status = $3
       RETURNING ${columns}`,
      [eventId, facultyId, fromStatus, toStatus],
    );
    return rows[0] || null;
  },
};
