-- +goose Up
-- The built-in list's description now points to the table's passing
-- interface column. Seeding never rewrites a list that exists, so change it
-- here, and only where nobody has edited the old text.
UPDATE trick_lists
SET description = 'Club passing patterns for two jugglers, written as four-handed siteswaps: the jugglers throw in turn, so every odd throw is a pass. The table below can show each pattern''s passing interface as a column: switch it on in the columns menu. Names compiled by Christian Kästner for Compatible Siteswaps: https://github.com/ckaestne/CompatSiteswaps'
WHERE name = 'Named four-handed siteswaps'
  AND description = 'Club passing patterns for two jugglers, written as four-handed siteswaps: the jugglers throw in turn, so every odd throw is a pass. Names compiled by Christian Kästner for Compatible Siteswaps: https://github.com/ckaestne/CompatSiteswaps';

-- +goose Down
UPDATE trick_lists
SET description = 'Club passing patterns for two jugglers, written as four-handed siteswaps: the jugglers throw in turn, so every odd throw is a pass. Names compiled by Christian Kästner for Compatible Siteswaps: https://github.com/ckaestne/CompatSiteswaps'
WHERE name = 'Named four-handed siteswaps'
  AND description LIKE '%switch it on in the columns menu.%';
