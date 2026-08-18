# public.tricks

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.trick_list_items](public.trick_list_items.md) [public.trick_tags](public.trick_tags.md) [public.trick_references](public.trick_references.md) [public.practice_log](public.practice_log.md) [public.goal](public.goal.md) |  |  |
| owner_id | uuid |  | false |  | [public.users](public.users.md) |  |
| name | text |  | true |  |  |  |
| siteswap_id | uuid |  | true |  | [public.siteswaps](public.siteswaps.md) |  |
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
| tricks_name_unique_idx | CREATE UNIQUE INDEX tricks_name_unique_idx ON public.tricks USING btree (name) WHERE (deleted_at IS NULL) |
| tricks_nameless_siteswap_unique_idx | CREATE UNIQUE INDEX tricks_nameless_siteswap_unique_idx ON public.tricks USING btree (siteswap_id) WHERE ((name IS NULL) AND (deleted_at IS NULL)) |

## Relations

```mermaid
erDiagram

"public.trick_list_items" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_tags" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (from_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.trick_references" }o--|| "public.tricks" : "FOREIGN KEY (to_trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.practice_log" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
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
  integer successes
  timestamp_with_time_zone performed_at
  timestamp_with_time_zone created_at
  uuid created_by FK
  timestamp_with_time_zone updated_at
  uuid updated_by FK
  timestamp_with_time_zone deleted_at
  uuid deleted_by FK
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
}
"public.users" {
  uuid id
  citext email
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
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
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
