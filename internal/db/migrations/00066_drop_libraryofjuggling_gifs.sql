-- +goose Up
-- The built-in Library of Juggling tricks came with a media link to the
-- site's GIF, and a copy of a trick copies its links. Our
-- Content-Security-Policy blocks images from that site, so the GIFs never
-- showed: the animator shows the pattern instead, and seeding no longer adds
-- them.
DELETE FROM trick_links
WHERE kind = 'media' AND url LIKE 'https://libraryofjuggling.com/JugglingGifs/%';

-- +goose Down
-- The links are gone; seeding before this change added the built-in ones.
SELECT 1;
