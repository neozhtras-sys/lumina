export const schema = `
CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS users (
 id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE CHECK(email=lower(email)), password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('student','teacher','admin')), avatar text NOT NULL DEFAULT '', disabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), last_course_id text, last_lesson_id text
);
CREATE TABLE IF NOT EXISTS courses (
 id text PRIMARY KEY, title text NOT NULL, description text NOT NULL, category text NOT NULL, author_id text NOT NULL REFERENCES users(id),
 author_role text NOT NULL DEFAULT 'Преподаватель', thumbnail text NOT NULL DEFAULT 'code', level text NOT NULL DEFAULT 'Базовый уровень',
 featured boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS modules (id text PRIMARY KEY, course_id text NOT NULL REFERENCES courses(id) ON DELETE CASCADE, title text NOT NULL, position integer NOT NULL);
CREATE TABLE IF NOT EXISTS lessons (
 id text PRIMARY KEY, module_id text NOT NULL REFERENCES modules(id) ON DELETE CASCADE, title text NOT NULL, duration integer NOT NULL CHECK(duration>0),
 type text NOT NULL CHECK(type IN ('video','text','quiz')), content_text text, video_url text, position integer NOT NULL
);
CREATE TABLE IF NOT EXISTS quiz_questions (
 id text PRIMARY KEY, lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, question text NOT NULL, options jsonb NOT NULL,
 correct_answer integer NOT NULL CHECK(correct_answer>=0), explanation text NOT NULL DEFAULT '', position integer NOT NULL
);
CREATE TABLE IF NOT EXISTS enrollments (user_id text NOT NULL REFERENCES users(id), course_id text NOT NULL REFERENCES courses(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,course_id));
CREATE TABLE IF NOT EXISTS lesson_progress (user_id text NOT NULL REFERENCES users(id), lesson_id text NOT NULL REFERENCES lessons(id), completed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,lesson_id));
CREATE TABLE IF NOT EXISTS quiz_attempts (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), lesson_id text NOT NULL REFERENCES lessons(id), answers jsonb NOT NULL, score integer NOT NULL CHECK(score BETWEEN 0 AND 100), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS notes (user_id text NOT NULL REFERENCES users(id), lesson_id text NOT NULL REFERENCES lessons(id), text text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,lesson_id));
CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, csrf_token text NOT NULL, user_id text REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS certificates (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), course_id text NOT NULL REFERENCES courses(id), issued_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,course_id));
CREATE TABLE IF NOT EXISTS audit_events (id text PRIMARY KEY, actor_id text REFERENCES users(id), action text NOT NULL, target_id text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_modules_course ON modules(course_id,position);
CREATE INDEX IF NOT EXISTS idx_lessons_module ON lessons(module_id,position);
CREATE INDEX IF NOT EXISTS idx_questions_lesson ON quiz_questions(lesson_id,position);
CREATE INDEX IF NOT EXISTS idx_progress_lesson ON lesson_progress(lesson_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user_lesson ON quiz_attempts(user_id,lesson_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
`;
