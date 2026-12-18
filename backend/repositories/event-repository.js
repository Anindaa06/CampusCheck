import { pool } from '../db/pool.js';
import QueryStream from 'pg-query-stream';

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
       WHERE status <> 'DRAFT'
         AND status <> 'ENDED'
         AND (status = 'LIVE' OR starts_at > now())
       ORDER BY CASE WHEN status = 'LIVE' THEN 0 ELSE 1 END,
                starts_at ASC, created_at ASC`,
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

  async getDashboardData(eventId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const { rows: eventRows } = await client.query(
        `SELECT ${columns} FROM events WHERE id = $1`,
        [eventId],
      );
      const event = eventRows[0] || null;
      if (!event) {
        await client.query('COMMIT');
        return null;
      }

      const [{ rows: checkedInRows }, { rows: registeredRows }, { rows: rateRows }] = await Promise.all([
        client.query(
          `SELECT u.name, u.roll_no, u.branch, u.year, c.checked_in_at
           FROM checkins c JOIN users u ON u.id = c.student_id
           WHERE c.event_id = $1
           ORDER BY c.checked_in_at`,
          [eventId],
        ),
        client.query(
          `SELECT u.name, u.roll_no, u.branch, u.year, r.registered_at
           FROM registrations r JOIN users u ON u.id = r.student_id
           LEFT JOIN checkins c ON c.event_id = r.event_id AND c.student_id = r.student_id
           WHERE r.event_id = $1 AND c.student_id IS NULL
           ORDER BY r.registered_at`,
          [eventId],
        ),
        client.query(
          `SELECT date_trunc('minute', checked_in_at) AS minute, count(*)::integer AS count
           FROM checkins WHERE event_id = $1
           GROUP BY date_trunc('minute', checked_in_at)
           ORDER BY minute`,
          [eventId],
        ),
      ]);

      await client.query('COMMIT');
      return {
        event,
        checkedIn: checkedInRows.map((row) => ({
          student: {
            name: row.name,
            rollNo: row.roll_no,
            branch: row.branch,
            year: row.year,
          },
          checkedInAt: row.checked_in_at,
        })),
        registeredNotArrived: registeredRows.map((row) => ({
          name: row.name,
          rollNo: row.roll_no,
          branch: row.branch,
          year: row.year,
          registeredAt: row.registered_at,
        })),
        checkinRate: rateRows,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },

  async streamAttendance(eventId) {
    const client = await pool.connect();
    let released = false;
    const release = (error) => {
      if (released) return;
      released = true;
      client.release(error);
    };

    const query = new QueryStream(
      `SELECT u.name, u.roll_no, u.branch, u.year, u.email,
              (r.student_id IS NOT NULL) AS registered,
              (c.student_id IS NOT NULL) AS checked_in,
              c.checked_in_at AS check_in_time
       FROM (
         SELECT event_id, student_id FROM registrations WHERE event_id = $1
       ) r
       FULL OUTER JOIN (
         SELECT event_id, student_id, checked_in_at FROM checkins WHERE event_id = $1
       ) c
         ON c.event_id = r.event_id AND c.student_id = r.student_id
       JOIN users u ON u.id = COALESCE(r.student_id, c.student_id)
       ORDER BY u.name, u.roll_no`,
      [eventId],
    );
    const stream = client.query(query);
    stream.once('end', () => release());
    stream.once('error', release);
    stream.once('close', () => {
      if (!stream.readableEnded) {
        release(new Error('Attendance query stream closed before completion'));
      } else {
        release();
      }
    });

    return {
      stream,
      close() {
        stream.destroy();
        release(new Error('Attendance CSV stream closed before completion'));
      },
    };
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
       SET status = $3::event_status,
           ended_at = CASE WHEN $3::text = 'ENDED' THEN now() ELSE ended_at END,
           final_count = CASE
             WHEN $3::text = 'ENDED' THEN (
               SELECT count(*)::integer FROM checkins WHERE event_id = $1
             )
             ELSE final_count
           END
       WHERE id = $1 AND status = $2::event_status AND faculty_id = $4
       RETURNING *`,
      [eventId, fromStatus, toStatus, facultyId],
    );
    return rows[0] || null;
  },
};
