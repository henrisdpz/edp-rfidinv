-- Preserve policies with a higher minimum than the previous default.
UPDATE core.organization SET settings = settings || '{"minimum":8}'::jsonb
WHERE settings->>'minimum' = '12';
