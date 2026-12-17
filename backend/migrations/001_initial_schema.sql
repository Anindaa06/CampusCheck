CREATE TYPE user_role AS ENUM ('faculty', 'student');
CREATE TYPE event_status AS ENUM ('DRAFT', 'LIVE', 'ENDED');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role user_role NOT NULL,
  roll_no text UNIQUE,
  branch text,
  year integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  faculty_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  description text,
  venue text,
  starts_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  status event_status NOT NULL DEFAULT 'DRAFT',
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  final_count integer NOT NULL DEFAULT 0 CHECK (final_count >= 0)
);

CREATE TABLE registrations (
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, student_id)
);
CREATE INDEX registrations_event_id_idx ON registrations(event_id);
CREATE INDEX registrations_student_id_idx ON registrations(student_id);

CREATE TABLE checkins (
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, student_id)
);
CREATE INDEX checkins_event_id_idx ON checkins(event_id);
CREATE INDEX checkins_student_id_idx ON checkins(student_id);
