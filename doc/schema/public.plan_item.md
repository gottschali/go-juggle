# public.plan_item

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false |  |  |  |
| session_id | uuid |  | false |  | [public.practice_session](public.practice_session.md) |  |
| position | text |  | false |  |  |  |
| kind | plan_item_kind |  | false |  |  |  |
| trick_id | uuid |  | true |  | [public.tricks](public.tricks.md) |  |
| note | text |  | true |  |  |  |
| metric | metric |  | true |  |  |  |
| stat | criterion_stat |  | true |  |  |  |
| comparator | comparator |  | true |  |  |  |
| target | numeric |  | true |  |  |  |
| side | hand_side |  | true |  |  |  |
| alarm | boolean | false | false |  |  |  |
| completed_at | timestamp with time zone |  | true |  |  |  |
| skipped_at | timestamp with time zone |  | true |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| plan_item_alarm_duration | CHECK | CHECK (((NOT alarm) OR (((metric = 'duration'::metric) AND (stat = 'total'::criterion_stat)) IS TRUE))) |
| plan_item_check | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| plan_item_note_text | CHECK | CHECK (((kind = 'note'::plan_item_kind) = (note IS NOT NULL))) |
| plan_item_override_complete | CHECK | CHECK (((num_nulls(metric, stat, comparator, target) = ANY (ARRAY[0, 4])) AND ((metric IS NULL) OR (trick_id IS NOT NULL)))) |
| plan_item_trick_kind | CHECK | CHECK (((kind = 'trick'::plan_item_kind) = (trick_id IS NOT NULL))) |
| plan_item_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| plan_item_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| plan_item_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| plan_item_trick_id_fkey | FOREIGN KEY | FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE |
| plan_item_session_id_fkey | FOREIGN KEY | FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE |
| plan_item_pkey | PRIMARY KEY | PRIMARY KEY (id) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| plan_item_pkey | CREATE UNIQUE INDEX plan_item_pkey ON public.plan_item USING btree (id) |
| plan_item_session_position_idx | CREATE UNIQUE INDEX plan_item_session_position_idx ON public.plan_item USING btree (session_id, "position") WHERE (deleted_at IS NULL) |
| plan_item_trick_id_idx | CREATE INDEX plan_item_trick_id_idx ON public.plan_item USING btree (trick_id) |

## Relations

```mermaid
erDiagram

"public.plan_item" }o--|| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"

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
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
