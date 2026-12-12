-- ФИО пользователя для окошка аккаунта на главном экране.
-- Поле необязательное: при регистрации можно передать только email и пароль,
-- ФИО можно указать позже (PATCH /me). IF NOT EXISTS — чтобы миграцию можно было накатить повторно.
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '';
