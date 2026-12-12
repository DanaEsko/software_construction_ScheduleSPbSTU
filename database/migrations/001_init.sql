-- Справочник учебных групп СПбПУ.
-- id совпадает с идентификатором группы в ruz.spbstu.ru (например, 45608),
-- поэтому собственная нумерация и таблица соответствия не нужны.
CREATE TABLE groups (
    id           INTEGER     PRIMARY KEY,
    name         TEXT        NOT NULL,
    faculty_id   INTEGER     NOT NULL,
    faculty_name TEXT        NOT NULL,
    synced_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ускоряет запрос «группы института» (GET /faculties/{id}/groups).
CREATE INDEX groups_faculty_idx ON groups (faculty_id);
-- Пользователи приложения.
CREATE TABLE users (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT        NOT NULL UNIQUE,   -- UNIQUE: второй пользователь с тем же e-mail получит ошибку (ответ 409)
    password_hash TEXT        NOT NULL,          -- хеш (bcrypt), пароль в открытом виде не хранится
    group_id      INTEGER     REFERENCES groups(id), -- может быть пустым: группу выбирают после регистрации
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ускоряет выборки пользователей по группе.
CREATE INDEX users_group_idx ON users (group_id);

CREATE TABLE schedule_cache (
    group_id   INTEGER     NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    week_start DATE        NOT NULL,
    payload    JSONB       NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, week_start)
);

CREATE TABLE tasks (
    id           BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT        NOT NULL,
    description  TEXT        NOT NULL DEFAULT '',
    deadline     TIMESTAMPTZ,
    status       TEXT        NOT NULL DEFAULT 'planned'
                             CHECK (status IN ('planned', 'in_progress', 'done')),
    subject_name TEXT        NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX tasks_user_status_deadline_idx ON tasks (user_id, status, deadline);

CREATE TABLE notes (
    id           BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT        NOT NULL,
    body         TEXT        NOT NULL DEFAULT '',
    subject_name TEXT        NOT NULL DEFAULT '',
    lesson_date  DATE,
    lesson_start TIME,
    tsv          TSVECTOR GENERATED ALWAYS AS (
                     to_tsvector('russian', coalesce(title, '') || ' ' || coalesce(body, ''))
                 ) STORED,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX notes_user_updated_idx ON notes (user_id, updated_at DESC);
CREATE INDEX notes_user_subject_idx ON notes (user_id, subject_name);
CREATE INDEX notes_tsv_idx ON notes USING GIN (tsv);
