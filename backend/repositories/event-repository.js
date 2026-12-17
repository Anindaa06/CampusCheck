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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: currentRows } = await client.query(
        `SELECT ${columns} FROM events WHERE id = $1 AND faculty_id = $2 FOR UPDATE`,
        [eventId, facultyId],
      );
      const current = currentRows[0];
      if (!current || current.status !== fromStatus) {
        await client.query('ROLLBACK');
        return null;
      }

      let finalCount = current.final_count;
      if (toStatus === 'ENDED') {
        const { rows: countRows } = await client.query(
          'SELECT count(*)::integer AS count FROM checkins WHERE event_id = $1',
          [eventId],
        );
        finalCount = countRows[0].count;
      }

      const { rows } = await client.query(
        `UPDATE events SET status = $3,
            ended_at = CASE WHEN $3 = 'ENDED' THEN now() ELSE ended_at END,
            final_count = $4
         WHERE id = $1 AND faculty_id = $2
         RETURNING ${columns}`,
        [eventId, facultyId, toStatus, finalCount],
      );
      await client.query('COMMIT');
      return rows[0] || null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};
