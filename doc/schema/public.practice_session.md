# public.practice_session

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.practice_log](public.practice_log.md) [public.plan_item](public.plan_item.md) [public.trick_review_event](public.trick_review_event.md) |  |  |
| user_id | uuid |  | false |  | [public.users](public.users.md) |  |
| started_at | timestamp with time zone |  | true |  |  |  |
| ended_at | timestamp with time zone |  | true |  |  |  |
| location | text |  | true |  |  |  |
| note | text |  | true |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |
| paused_at | timestamp with time zone |  | true |  |  |  |
| paused_seconds | integer | 0 | false |  |  |  |
| status | session_status |  | false |  |  |  |
| scheduled_for | date |  | true |  |  |  |
| template_id | uuid |  | true |  | [public.practice_template](public.practice_template.md) |  |
| constraints | jsonb |  | true |  |  |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| practice_session_at_most_a_day | CHECK | CHECK ((ended_at <= (started_at + '1 day'::interval))) |
| practice_session_check | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| practice_session_check1 | CHECK | CHECK (((paused_at IS NULL) OR (ended_at IS NULL))) |
| practice_session_done_ended | CHECK | CHECK (((status = 'done'::session_status) = (ended_at IS NOT NULL))) |
| practice_session_ends_after_start | CHECK | CHECK ((ended_at > started_at)) |
| practice_session_paused_seconds_check | CHECK | CHECK ((paused_seconds >= 0)) |
| practice_session_planned_unstarted | CHECK | CHECK (((status = 'planned'::session_status) = (started_at IS NULL))) |
| practice_session_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_session_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_session_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| practice_session_user_id_fkey | FOREIGN KEY | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE |
| practice_session_pkey | PRIMARY KEY | PRIMARY KEY (id) |
| practice_session_template_id_fkey | FOREIGN KEY | FOREIGN KEY (template_id) REFERENCES practice_template(id) ON DELETE SET NULL |

## Indexes

| Name | Definition |
| ---- | ---------- |
| practice_session_pkey | CREATE UNIQUE INDEX practice_session_pkey ON public.practice_session USING btree (id) |
| practice_session_user_id_idx | CREATE INDEX practice_session_user_id_idx ON public.practice_session USING btree (user_id) |
| practice_session_up_next_idx | CREATE UNIQUE INDEX practice_session_up_next_idx ON public.practice_session USING btree (user_id) WHERE ((status = 'planned'::session_status) AND (scheduled_for IS NULL) AND (deleted_at IS NULL)) |
| practice_session_user_status_idx | CREATE INDEX practice_session_user_status_idx ON public.practice_session USING btree (user_id, status) WHERE (deleted_at IS NULL) |
| practice_session_scheduled_for_idx | CREATE INDEX practice_session_scheduled_for_idx ON public.practice_session USING btree (user_id, scheduled_for) WHERE ((status = 'planned'::session_status) AND (deleted_at IS NULL)) |
| practice_session_template_id_idx | CREATE INDEX practice_session_template_id_idx ON public.practice_session USING btree (template_id) |

## Triggers

| Name | Definition |
| ---- | ---------- |
| practice_session_times_guard_trigger | CREATE TRIGGER practice_session_times_guard_trigger BEFORE INSERT OR UPDATE OF started_at, ended_at ON public.practice_session FOR EACH ROW EXECUTE FUNCTION practice_session_times_guard() |

## Relations

```mermaid
erDiagram

"public.practice_log" }o--o| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.trick_review_event" }o--o| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE SET NULL"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--o| "public.practice_template" : "FOREIGN KEY (template_id) REFERENCES practice_template(id) ON DELETE SET NULL"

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
"public.plan_item" {
  uuid id
  uuid session_id FK
  text position
  plan_item_kind kind
  uuid trick_id FK
  text note
  metric metric
  criterion_stat stat
  comparator comparator
  numeric target
  hand_side side
  boolean alarm
  timestamp_with_time_zone completed_at
  timestamp_with_time_zone skipped_at
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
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
"public.practice_template" {
  uuid id
  uuid user_id FK
  text name
  text description
  text icon
  list_visibility visibility
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
  jsonb constraints
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
