# public.tricks

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.trick_list_items](public.trick_list_items.md) [public.trick_tags](public.trick_tags.md) [public.trick_references](public.trick_references.md) [public.trick_links](public.trick_links.md) [public.trick_notes](public.trick_notes.md) [public.practice_log](public.practice_log.md) [public.goal](public.goal.md) [public.plan_item](public.plan_item.md) [public.practice_criterion](public.practice_criterion.md) [public.trick_review](public.trick_review.md) [public.trick_review_event](public.trick_review_event.md) [public.practice_template_item](public.practice_template_item.md) [public.trick_rate](public.trick_rate.md) |  |  |
| owner_id | uuid |  | false |  | [public.users](public.users.md) |  |
| name | text |  | true |  |  |  |
| siteswap_id | uuid |  | true |  | [public.siteswaps](public.siteswaps.md) |  |
| description | text |  | true |  |  |  |
| difficulty | smallint |  | true |  |  |  |
| num_props | smallint |  | true |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| tricks_check | CHECK | CHECK (((name IS NOT NULL) OR (siteswap_id IS NOT NULL))) |
| tricks_check1 | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| tricks_difficulty_check | CHECK | CHECK (((difficulty >= 1) AND (difficulty <= 10))) |
| tricks_num_props_check | CHECK | CHECK ((num_props >= 1)) |
| tricks_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| tricks_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| tricks_owner_id_fkey | FOREIGN KEY | FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE |
| tricks_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| tricks_siteswap_id_fkey | FOREIGN KEY | FOREIGN KEY (siteswap_id) REFERENCES siteswaps(id) |
| tricks_pkey | PRIMARY KEY | PRIMARY KEY (id) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| tricks_pkey | CREATE UNIQUE INDEX tricks_pkey ON public.tricks USING btree (id) |
| tricks_owner_id_idx | CREATE INDEX tricks_owner_id_idx ON public.tricks USING btree (owner_id) |
| tricks_owner_name_unique_idx | CREATE UNIQUE INDEX tricks_owner_name_unique_idx ON public.tricks USING btree (owner_id, name) WHERE (deleted_at IS NULL) |
| tricks_owner_nameless_siteswap_unique_idx | CREATE UNIQUE INDEX tricks_owner_nameless_siteswap_unique_idx ON public.tricks USING btree (owner_id, siteswap_id) WHERE ((name IS NULL) AND (deleted_at IS NULL)) |

## Relations

```mermaid
erDiagram

"public.trick_list_items" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (from_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (to_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_links" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_notes" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_review" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_review_event" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_template_item" }o--o| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_rate" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--o| "public.siteswaps" : "FOREIGN KEY (siteswap_id) REFERENCES siteswaps(id)"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"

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
"public.trick_list_items" {
  uuid trick_list_id FK
  uuid trick_id FK
  text position
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
}
"public.trick_tags" {
  uuid trick_id FK
  uuid tag_id FK
  uuid tagged_by FK
  timestamp_with_time_zone created_at
}
"public.trick_references" {
  uuid id
  uuid from_trick_id FK
  uuid to_trick_id FK
  ref_kind kind
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
}
"public.trick_links" {
  uuid id
  uuid trick_id FK
  link_kind kind
  text url
  text label
  timestamp_with_time_zone created_at
  uuid created_by FK
}
"public.trick_notes" {
  uuid user_id FK
  uuid trick_id FK
  text note
  smallint difficulty
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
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
"public.goal" {
  uuid id
  uuid user_id FK
  uuid trick_id FK
  metric metric
  goal_stat stat
  comparator comparator
  numeric target
  integer window_sessions
  timestamp_with_time_zone deadline
  timestamp_with_time_zone achieved_at
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
  hand_side side
  text description
  uuid trick_list_id FK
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
"public.practice_criterion" {
  uuid id
  uuid user_id FK
  uuid trick_id FK
  metric metric
  criterion_stat stat
  comparator comparator
  numeric target
  hand_side side
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
}
"public.trick_review" {
  uuid user_id FK
  uuid trick_id FK
  timestamp_with_time_zone due_at
  integer interval_days
  numeric ease
  integer lapses
  boolean opted_out
  timestamp_with_time_zone last_reviewed_at
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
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
"public.practice_template_item" {
  uuid id
  uuid template_id FK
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
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
}
"public.trick_rate" {
  uuid user_id FK
  uuid trick_id FK
  numeric catches_per_minute
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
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
"public.siteswaps" {
  uuid id
  text notation
  integer num_props
  integer period
  integer max_throw
  boolean is_excited
  boolean is_prime
  boolean is_multiplex
  boolean is_sync
  boolean is_passing
  integer multiplex
  integer jugglers
  integer__ heights
  text__ orbits
  jsonb info
  integer analysis_version
  timestamp_with_time_zone created_at
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
