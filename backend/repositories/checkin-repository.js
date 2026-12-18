import { pool } from '../db/pool.js';

export const checkinRepository = {
  async registerStudent(eventId, studentId) {
    const { rows } = await pool.query(
      `INSERT INTO registrations (event_id, student_id)
       SELECT id, $2 FROM events WHERE id = $1 AND status <> 'ENDED'
       ON CONFLICT (event_id, student_id) DO NOTHING
       RETURNING event_id`,
      [eventId, studentId],
    );
    if (rows.length > 0) return { status: 'registered' };

    const { rows: eventRows } = await pool.query(
      'SELECT status FROM events WHERE id = $1',
      [eventId],
    );
    if (!eventRows[0]) return { status: 'missing' };
    if (eventRows[0].status === 'ENDED') return { status: 'ended' };
    return { status: 'already_registered' };
  },

  async beginCheckin(eventId) {
    const client = await pool.connect();
    let closed = false;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT id, status, capacity FROM events WHERE id = $1 FOR SHARE`,
        [eventId],
      );
      const event = rows[0] || null;

      return {
        event,
        async insert(studentId) {
          const { rows: insertRows } = await client.query(
            `INSERT INTO checkins (event_id, student_id)
             VALUES ($1, $2)
             ON CONFLICT (event_id, student_id) DO NOTHING
             RETURNING student_id, checked_in_at`,
            [eventId, studentId],
          );
          if (insertRows.length === 0) return { inserted: false };

          const { rows: studentRows } = await client.query(
            `SELECT name, roll_no, branch, year FROM users WHERE id = $1`,
            [studentId],
          );
          const student = studentRows[0];
          return {
            inserted: true,
            student: {
              name: student.name,
              rollNo: student.roll_no,
              branch: student.branch,
              year: student.year,
            },
            checkedInAt: insertRows[0].checked_in_at,
          };
        },
        async commit() {
          if (closed) return;
          await client.query('COMMIT');
          closed = true;
          client.release();
        },
        async rollback() {
          if (closed) return;
          await client.query('ROLLBACK');
          closed = true;
          client.release();
        },
      };
    } catch (error) {
      if (!closed) {
        try {
          await client.query('ROLLBACK');
        } finally {
          client.release();
          closed = true;
        }
      }
      throw error;
    }
  },
};
