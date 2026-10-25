# public.practice_log

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.trick_review_event](public.trick_review_event.md) |  |  |
| user_id | uuid |  | false |  | [public.users](public.users.md) |  |
| session_id | uuid |  | true |  | [public.practice_session](public.practice_session.md) |  |
| trick_id | uuid |  | false |  | [public.tricks](public.tricks.md) |  |
| metric | metric |  | false |  |  |  |
| grain | grain |  | false |  |  |  |
| attempts | integer |  | false |  |  |  |
| sum_value | numeric |  | true |  |  |  |
| max_value | numeric |  | true |  |  |  |
| min_value | numeric |  | true |  |  |  |
| performed_at | timestamp with time zone |  | false |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |
| side | hand_side |  | true |  |  |  |
| duration_seconds | numeric |  | true |  |  |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| practice_log_attempts_check | CHECK | CHECK ((attempts >= 1)) |
| practice_log_check | CHECK | CHECK (((grain <> 'observation'::grain) OR (attempts = 1))) |
| practice_log_check1 | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| practice_log_duration_on_catches | CHECK | CHECK (((duration_seconds IS NULL) OR ((metric = 'catches'::metric) AND (duration_seconds > (0)::numeric)))) |
| practice_log_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_log_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_log_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_log_user_id_fkey | FOREIGN KEY | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE |
| practice_log_trick_id_fkey | FOREIGN KEY | FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE |
| practice_log_session_id_fkey | FOREIGN KEY | FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE |
| practice_log_pkey | PRIMARY KEY | PRIMARY KEY (id) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| practice_log_pkey | CREATE UNIQUE INDEX practice_log_pkey ON public.practice_log USING btree (id) |
| practice_log_user_trick_idx | CREATE INDEX practice_log_user_trick_idx ON public.practice_log USING btree (user_id, trick_id) |
| practice_log_session_id_idx | CREATE INDEX practice_log_session_id_idx ON public.practice_log USING btree (session_id) |
| practice_log_trick_id_idx | CREATE INDEX practice_log_trick_id_idx ON public.practice_log USING btree (trick_id) |
| practice_log_summary_unique_idx | CREATE UNIQUE INDEX practice_log_summary_unique_idx ON public.practice_log USING btree (session_id, trick_id, metric) WHERE ((grain = 'summary'::grain) AND (deleted_at IS NULL)) |

## Triggers

| Name | Definition |
| ---- | ---------- |
| practice_log_guard_trigger | CREATE TRIGGER practice_log_guard_trigger BEFORE INSERT OR UPDATE ON public.practice_log FOR EACH ROW EXECUTE FUNCTION practice_log_guard() |

## Relations

```mermaid
erDiagram

"public.trick_review_event" }o--o| "public.practice_log" : "FOREIGN KEY (log_id) REFERENCES practice_log(id) ON DELETE SET NULL"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--o| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"

"public.practice_log" {
  uuid id
  uuid user_id FK
  uuid session_id FK
  uuid trick_id FK
  metric metric
  grain grain
  integer attempts
  numeric sum_value
  numeric max_value
  numeric min_value
  timestamp_with_time_zone performed_at
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
  hand_side side
  numeric duration_seconds
}
"public.trick_review_event" {
  uuid id
  uuid user_id FK
  uuid trick_id FK
  timestamp_with_time_zone graded_at
  review_grade grade
  review_source source
  uuid log_id FK
  uuid session_id FK
  numeric achieved
  numeric target
  integer interval_days_after
  numeric ease_after
  timestamp_with_time_zone due_at_after
  timestamp_with_time_zone created_at
}
"public.users" {
  uuid id
  citext email
  text password_hash
  boolean is_system
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  citext username
  user_role role
  timestamp_with_time_zone banned_at
  timestamp_with_time_zone last_seen_at
}
"public.practice_session" {
  uuid id
  uuid user_id FK
  timestamp_with_time_zone started_at
  timestamp_with_time_zone ended_at
  text location
  text note
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
  timestamp_with_time_zone paused_at
  integer paused_seconds
  session_status status
  date scheduled_for
  uuid template_id FK
  jsonb constraints
}
"public.tricks" {
  uuid id
  uuid owner_id FK
  text name
  uuid siteswap_id FK
  text description
  smallint difficulty
  smallint num_props
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
