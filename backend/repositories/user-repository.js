import { pool } from '../db/pool.js';

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    rollNo: row.roll_no,
    branch: row.branch,
    year: row.year,
    createdAt: row.created_at,
  };
}

export const userRepository = {
  async createUser({ name, email, passwordHash, role, rollNo = null, branch = null, year = null }) {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, roll_no, branch, year)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, email, password_hash, role, roll_no, branch, year, created_at`,
      [name, email, passwordHash, role, rollNo, branch, year],
    );
    return mapUser(rows[0]);
  },

  async findByEmail(email) {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash, role, roll_no, branch, year, created_at
       FROM users WHERE email = $1`,
      [email],
    );
    return mapUser(rows[0]);
  },

  async findById(id) {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash, role, roll_no, branch, year, created_at
       FROM users WHERE id = $1`,
      [id],
    );
    return mapUser(rows[0]);
  },
};
