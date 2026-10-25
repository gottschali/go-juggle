# juggle

## Tables

| Name | Columns | Comment | Type |
| ---- | ------- | ------- | ---- |
| [public.users](public.users.md) | 10 |  | BASE TABLE |
| [public.sessions](public.sessions.md) | 5 |  | BASE TABLE |
| [public.siteswaps](public.siteswaps.md) | 17 |  | BASE TABLE |
| [public.tricks](public.tricks.md) | 13 |  | BASE TABLE |
| [public.trick_lists](public.trick_lists.md) | 13 |  | BASE TABLE |
| [public.trick_list_items](public.trick_list_items.md) | 9 |  | BASE TABLE |
| [public.tags](public.tags.md) | 11 |  | BASE TABLE |
| [public.trick_tags](public.trick_tags.md) | 4 |  | BASE TABLE |
| [public.trick_references](public.trick_references.md) | 8 |  | BASE TABLE |
| [public.trick_links](public.trick_links.md) | 7 |  | BASE TABLE |
| [public.trick_notes](public.trick_notes.md) | 6 |  | BASE TABLE |
| [public.practice_session](public.practice_session.md) | 18 |  | BASE TABLE |
| [public.practice_log](public.practice_log.md) | 19 |  | BASE TABLE |
| [public.goal](public.goal.md) | 19 |  | BASE TABLE |
| [public.builtin_seed](public.builtin_seed.md) | 3 |  | BASE TABLE |
| [public.trick_list_follows](public.trick_list_follows.md) | 3 |  | BASE TABLE |
| [public.user_settings](public.user_settings.md) | 7 |  | BASE TABLE |
| [public.siteswap_trivia](public.siteswap_trivia.md) | 14 |  | BASE TABLE |
| [public.plan_item](public.plan_item.md) | 20 |  | BASE TABLE |
| [public.practice_criterion](public.practice_criterion.md) | 14 |  | BASE TABLE |
| [public.trick_review](public.trick_review.md) | 10 |  | BASE TABLE |
| [public.trick_review_event](public.trick_review_event.md) | 14 |  | BASE TABLE |
| [public.practice_template](public.practice_template.md) | 13 |  | BASE TABLE |
| [public.practice_template_item](public.practice_template_item.md) | 18 |  | BASE TABLE |
| [public.practice_reading](public.practice_reading.md) | 14 |  | VIEW |
| [public.trick_rate](public.trick_rate.md) | 5 |  | BASE TABLE |
| [public.feedback](public.feedback.md) | 8 |  | BASE TABLE |

## Stored procedures and functions

| Name | ReturnType | Arguments | Type |
| ---- | ------- | ------- | ---- |
| public.min | citext | citext | a |
| public.max | citext | citext | a |
| public.texticlike | bool | citext, citext | FUNCTION |
| public.texticnlike | bool | citext, citext | FUNCTION |
| public.texticregexeq | bool | citext, citext | FUNCTION |
| public.texticregexne | bool | citext, citext | FUNCTION |
| public.texticlike | bool | citext, text | FUNCTION |
| public.texticnlike | bool | citext, text | FUNCTION |
| public.texticregexeq | bool | citext, text | FUNCTION |
| public.texticregexne | bool | citext, text | FUNCTION |
| public.regexp_match | _text | citext, citext | FUNCTION |
| public.regexp_match | _text | citext, citext, text | FUNCTION |
| public.regexp_matches | _text | citext, citext | FUNCTION |
| public.regexp_matches | _text | citext, citext, text | FUNCTION |
| public.regexp_replace | text | citext, citext, text | FUNCTION |
| public.regexp_replace | text | citext, citext, text, text | FUNCTION |
| public.regexp_split_to_array | _text | citext, citext | FUNCTION |
| public.regexp_split_to_array | _text | citext, citext, text | FUNCTION |
| public.regexp_split_to_table | text | citext, citext | FUNCTION |
| public.regexp_split_to_table | text | citext, citext, text | FUNCTION |
| public.strpos | int4 | citext, citext | FUNCTION |
| public.replace | text | citext, citext, citext | FUNCTION |
| public.split_part | text | citext, citext, integer | FUNCTION |
| public.translate | text | citext, citext, text | FUNCTION |
| public.practice_log_guard | trigger |  | FUNCTION |
| public.practice_session_times_guard | trigger |  | FUNCTION |

## Enums

| Name | Values |
| ---- | ------- |
| public.color_scheme | auto, dark, light |
| public.comparator | gte, lte |
| public.criterion_stat | best, count, mean, total |
| public.goal_stat | best, mean, total |
| public.grain | observation, summary |
| public.hand_side | left, right |
| public.link_kind | media, source |
| public.list_visibility | private, public, shared |
| public.metric | catches, duration |
| public.plan_item_kind | note, review_slot, trick |
| public.ref_kind | prerequisite, related, variation |
| public.review_grade | easy, fail, good, hard |
| public.review_source | derived, manual |
| public.session_status | active, done, planned |
| public.user_role | admin, user |

## Relations

```mermaid
erDiagram

"public.sessions" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tricks" }o--o| "public.siteswaps" : "FOREIGN KEY (siteswap_id) REFERENCES siteswaps(id)"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--o| "public.trick_lists" : "FOREIGN KEY (forked_from_id) REFERENCES trick_lists(id) ON DELETE SET NULL"
"public.trick_list_items" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_items" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_list_items" }o--|| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE CASCADE"
"public.tags" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--o| "public.users" : "FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE"
"public.tags" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.users" : "FOREIGN KEY (tagged_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.tags" : "FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_references" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (from_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (to_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_links" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_links" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_notes" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_notes" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_session" }o--o| "public.practice_template" : "FOREIGN KEY (template_id) REFERENCES practice_template(id) ON DELETE SET NULL"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_log" }o--o| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE SET NULL"
"public.trick_list_follows" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_list_follows" }o--|| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE CASCADE"
"public.user_settings" |o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.siteswap_trivia" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.siteswap_trivia" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.plan_item" }o--o| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.plan_item" }o--|| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_criterion" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_review" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_review" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_review_event" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_review_event" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_review_event" }o--o| "public.practice_session" : "FOREIGN KEY (session_id) REFERENCES practice_session(id) ON DELETE SET NULL"
"public.trick_review_event" }o--o| "public.practice_log" : "FOREIGN KEY (log_id) REFERENCES practice_log(id) ON DELETE SET NULL"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.practice_template_item" }o--o| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_template_item" }o--|| "public.practice_template" : "FOREIGN KEY (template_id) REFERENCES practice_template(id) ON DELETE CASCADE"
"public.trick_rate" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_rate" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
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
  timestamp_with_time_zone created_at
  boolean is_passing
  integer multiplex
  integer jugglers
  integer__ heights
  text__ orbits
  jsonb info
  integer analysis_version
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
"public.builtin_seed" {
  text name
  text checksum
  timestamp_with_time_zone applied_at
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
"public.practice_reading" {
  uuid id
  uuid user_id
  uuid session_id
  uuid trick_id
  metric metric
  grain grain
  integer attempts
  numeric sum_value
  numeric max_value
  numeric min_value
  timestamp_with_time_zone performed_at
  hand_side side
  timestamp_with_time_zone deleted_at
  boolean alone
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
