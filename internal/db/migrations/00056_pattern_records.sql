-- +goose Up
-- What jugglers elsewhere have done on a siteswap, refreshed by
-- cmd/recordsync. A row per unit, since converting catches into time takes
-- a guess at the juggler's speed. median, p75 and best are each juggler's
-- best result: catches, or seconds for duration.
CREATE TABLE pattern_record (
    siteswap_id    uuid NOT NULL REFERENCES siteswaps (id) ON DELETE CASCADE,
    source         text NOT NULL,
    metric         metric NOT NULL,
    jugglers       integer NOT NULL CHECK (jugglers > 0),
    median         integer NOT NULL CHECK (median > 0),
    p75            integer NOT NULL CHECK (p75 >= median),
    best           integer NOT NULL CHECK (best >= p75),
    holder         text NOT NULL,
    holder_country text,
    performed_on   date,
    url            text NOT NULL CHECK (url ~ '^https://'),
    fetched_at     timestamptz NOT NULL,
    PRIMARY KEY (siteswap_id, source, metric)
);

-- +goose Down
DROP TABLE pattern_record;
