# public.trick_lists

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | uuid |  | false | [public.trick_lists](public.trick_lists.md) [public.trick_list_items](public.trick_list_items.md) [public.goal](public.goal.md) [public.trick_list_follows](public.trick_list_follows.md) |  |  |
| user_id | uuid |  | false |  | [public.users](public.users.md) |  |
| name | text |  | false |  |  |  |
| description | text |  | true |  |  |  |
| icon | text |  | true |  |  |  |
| visibility | list_visibility | 'private'::list_visibility | false |  |  |  |
| created_at | timestamp with time zone |  | false |  |  |  |
| created_by | uuid |  | false |  | [public.users](public.users.md) |  |
| updated_at | timestamp with time zone |  | false |  |  |  |
| updated_by | uuid |  | false |  | [public.users](public.users.md) |  |
| deleted_at | timestamp with time zone |  | true |  |  |  |
| deleted_by | uuid |  | true |  | [public.users](public.users.md) |  |
| forked_from_id | uuid |  | true |  | [public.trick_lists](public.trick_lists.md) |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| trick_lists_check | CHECK | CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))) |
| trick_lists_created_by_fkey | FOREIGN KEY | FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE |
| trick_lists_deleted_by_fkey | FOREIGN KEY | FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE |
| trick_lists_updated_by_fkey | FOREIGN KEY | FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE |
| trick_lists_user_id_fkey | FOREIGN KEY | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE |
| trick_lists_forked_from_id_fkey | FOREIGN KEY | FOREIGN KEY (forked_from_id) REFERENCES trick_lists(id) ON DELETE SET NULL |
| trick_lists_pkey | PRIMARY KEY | PRIMARY KEY (id) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| trick_lists_pkey | CREATE UNIQUE INDEX trick_lists_pkey ON public.trick_lists USING btree (id) |
| trick_lists_user_id_idx | CREATE INDEX trick_lists_user_id_idx ON public.trick_lists USING btree (user_id) |
| trick_lists_forked_from_id_idx | CREATE INDEX trick_lists_forked_from_id_idx ON public.trick_lists USING btree (forked_from_id) WHERE (forked_from_id IS NOT NULL) |
| trick_lists_public_name_idx | CREATE INDEX trick_lists_public_name_idx ON public.trick_lists USING btree (name) WHERE ((visibility = 'public'::list_visibility) AND (deleted_at IS NULL)) |

## Relations

```mermaid
erDiagram

"public.trick_lists" }o--o| "public.trick_lists" : "FOREIGN KEY (forked_from_id) REFERENCES trick_lists(id) ON DELETE SET NULL"
"public.trick_list_items" }o--|| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE CASCADE"
"public.goal" }o--o| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE SET NULL"
"public.trick_list_follows" }o--|| "public.trick_lists" : "FOREIGN KEY (trick_list_id) REFERENCES trick_lists(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--|| "public.users" : "FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE CASCADE"
"public.trick_lists" }o--o| "public.users" : "FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE CASCADE"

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
