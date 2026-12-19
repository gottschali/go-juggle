-- +goose Up
-- An outside record is of one prop (doc/adr/0014): 7 clubs is not 7
-- balls. Every record so far came from juggling-records.com's ball list.
ALTER TABLE pattern_record ADD COLUMN prop prop_kind NOT NULL DEFAULT 'balls';
ALTER TABLE pattern_record DROP CONSTRAINT pattern_record_pkey;
ALTER TABLE pattern_record ADD PRIMARY KEY (siteswap_id, source, metric, prop);

-- +goose Down
DELETE FROM pattern_record WHERE prop <> 'balls';
ALTER TABLE pattern_record DROP CONSTRAINT pattern_record_pkey;
ALTER TABLE pattern_record ADD PRIMARY KEY (siteswap_id, source, metric);
ALTER TABLE pattern_record DROP COLUMN prop;
