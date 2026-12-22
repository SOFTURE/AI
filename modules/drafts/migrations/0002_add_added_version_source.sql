-- A version the app wrote itself through addDraft gets its own source, `added`, instead of `generated` (the first
-- AI answer). The first versions addDraft stored before are relabelled: a first version with no model can only come
-- from addDraft, since a model-written version always names its model.
-- Rollback: UPDATE drafts.versions SET source = 'generated' WHERE source = 'added';
--   ALTER TABLE drafts.versions DROP CONSTRAINT versions_source_check;
--   ALTER TABLE drafts.versions ADD CONSTRAINT versions_source_check CHECK (source IN ('generated', 'revised', 'edited'));
--   DELETE FROM softure.migrations WHERE module = 'drafts' AND version = 2;

-- Was: CHECK (source IN ('generated', 'revised', 'edited')), unnamed in 0001.
ALTER TABLE versions DROP CONSTRAINT versions_source_check;
-- added: the app's own text (addDraft).
ALTER TABLE versions ADD CONSTRAINT versions_source_check CHECK (source IN ('generated', 'added', 'revised', 'edited'));

UPDATE versions SET source = 'added' WHERE version = 1 AND source = 'generated' AND model IS NULL;
