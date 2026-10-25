# public.users

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.sessions](public.sessions.md) [public.tricks](public.tricks.md) [public.trick_lists](public.trick_lists.md) [public.trick_list_items](public.trick_list_items.md) [public.tags](public.tags.md) [public.trick_tags](public.trick_tags.md) [public.trick_references](public.trick_references.md) [public.trick_links](public.trick_links.md) [public.trick_notes](public.trick_notes.md) [public.practice_session](public.practice_session.md) [public.practice_log](public.practice_log.md) [public.goal](public.goal.md) [public.trick_list_follows](public.trick_list_follows.md) [public.user_settings](public.user_settings.md) [public.siteswap_trivia](public.siteswap_trivia.md) [public.plan_item](public.plan_item.md) [public.practice_criterion](public.practice_criterion.md) [public.trick_review](public.trick_review.md) [public.trick_review_event](public.trick_review_event.md) [public.practice_template](public.practice_template.md) [public.practice_template_item](public.practice_template_item.md) [public.trick_rate](public.trick_rate.md) [public.feedback](public.feedback.md) |  |  |
| email | citext |  | false |  |  |  |
| password_hash | text |  | true |  |  |  |
| is_system | boolean | false | false |  |  |  |
| created_at | timestamp with time zone | now() | false |  |  |  |
| updated_at | timestamp with time zone | now() | false |  |  |  |
| username | citext |  | false |  |  |  |
| role | user_role | 'user'::user_role | false |  |  |  |
| banned_at | timestamp with time zone |  | true |  |  |  |
| last_seen_at | timestamp with time zone |  | true |  |  |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| users_username_format | CHECK | CHECK ((username ~ '^[A-Za-z0-9_.-]{4,20}$'::citext)) |
| users_pkey | PRIMARY KEY | PRIMARY KEY (id) |
| users_email_key | UNIQUE | UNIQUE (email) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| users_pkey | CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id) |
| users_email_key | CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email) |
| users_username_unique_idx | CREATE UNIQUE INDEX users_username_unique_idx ON public.users USING btree (username) |
| users_last_seen_at_idx | CREATE INDEX users_last_seen_at_idx ON public.users USING btree (last_seen_at) |

## Relations

```mermaid
erDiagram

"public.sessions" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--o| "public.users" : "FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.users" : "FOREIGN KEY (tagged_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_references" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_links" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_notes" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_follows" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.user_settings" |o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.siteswap_trivia" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.siteswap_trivia" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_review" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_review_event" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_rate" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.feedback" }o--o| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL"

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
"public.sessions" {
  uuid id
  uuid user_id FK
  bytea token_hash
  timestamp_with_time_zone expires_at
  timestamp_with_time_zone created_at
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
"public.trick_lists" {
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
  uuid forked_from_id FK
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
"public.tags" {
  uuid id
  uuid owner_id FK
  text name
  boolean is_fixed
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
  text color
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
"public.trick_list_follows" {
  uuid user_id FK
  uuid trick_list_id FK
  timestamp_with_time_zone created_at
}
"public.user_settings" {
  uuid user_id FK
  boolean practice_reminders
  timestamp_with_time_zone updated_at
  color_scheme color_scheme
  integer snooze_days
  boolean news_emails
  boolean tour_completed
}
"public.siteswap_trivia" {
  uuid id
  text notation
  text pattern
  text title
  text description
  text link_url
  text image_path
  text image_credit
  text image_source
  text builtin_key
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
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
"public.feedback" {
  uuid id
  uuid user_id FK
  text email
  text message
  text page
  text user_agent
  timestamp_with_time_zone created_at
  timestamp_with_time_zone resolved_at
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
