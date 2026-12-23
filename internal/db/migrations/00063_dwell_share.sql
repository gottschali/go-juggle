-- +goose Up
-- A trick animation's dwellPct was a place on the animator's slider, 0% for
-- 0.4 beats to 100% for 1.9. It is now the share of its time a hand holds a
-- prop, a hand throwing every second beat: beats / 2, so 20% to 95% over
-- the same beats. The same dwell, rewritten in the new measure.
UPDATE tricks
SET animation = jsonb_set(animation, '{dwellPct}',
    to_jsonb(20 + 0.75 * (animation ->> 'dwellPct')::numeric))
WHERE animation ? 'dwellPct';

-- +goose Down
UPDATE tricks
SET animation = jsonb_set(animation, '{dwellPct}',
    to_jsonb(greatest(0, least(100, ((animation ->> 'dwellPct')::numeric - 20) / 0.75))))
WHERE animation ? 'dwellPct';
