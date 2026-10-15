# public.goal

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false |  |  |  |
| user_id | uuid |  | false |  | [public.users](public.users.md) |  |
| trick_id | uuid |  | false |  | [public.tricks](public.tricks.md) |  |
| metric | metric |  | true |  |  |  |
| stat | goal_stat |  | true |  |  |  |
| comparator | comparator |  | true |  |  |  |
| target | numeric |  | true |  |  |  |
| window_sessions | integer |  | true |  |  |  |
| deadline | timestamp with time zone |  | true |  |  |  |
| achieved_at | timestamp with time zone |  | true |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |
| side | hand_side |  | true |  |  |  |
| description | text |  | true |  |  |  |
| trick_list_id | uuid |  | true |  | [public.trick_lists](public.trick_lists.md) |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| goal_check | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| goal_description_check | CHECK | CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 200))) |
| goal_kind_check | CHECK | CHECK ((((description IS NULL) AND (metric IS NOT NULL) AND (stat IS NOT NULL) AND (comparator IS NOT NULL) AND (target IS NOT NULL)) OR ((description IS NOT NULL) AND (metric IS NULL) AND (stat IS NULL) AND (comparator IS NULL) AND (target IS NULL) AND (window_sessions IS NULL)))) |
| goal_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| goal_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| goal_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| goal_user_id_fkey | FOREIGN KEY | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE |
| goal_trick_id_fkey | FOREIGN KEY | FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE |
| goal_trick_list_id_fkey | FOREIGN KEY | FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE SET NULL |
| goal_pkey | PRIMARY KEY | PRIMARY KEY (id) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| goal_pkey | CREATE UNIQUE INDEX goal_pkey ON public.goal USING btree (id) |
| goal_user_id_idx | CREATE INDEX goal_user_id_idx ON public.goal USING btree (user_id) |
| goal_trick_id_idx | CREATE INDEX goal_trick_id_idx ON public.goal USING btree (trick_id) |
| goal_trick_list_id_idx | CREATE INDEX goal_trick_list_id_idx ON public.goal USING btree (trick_list_id) WHERE (trick_list_id IS NOT NULL) |

## Relations

```mermaid
erDiagram

"public.goal" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.tricks" : "FOREIGN KEY (trick_id) REFERENCES tricks(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE SET NULL"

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
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
