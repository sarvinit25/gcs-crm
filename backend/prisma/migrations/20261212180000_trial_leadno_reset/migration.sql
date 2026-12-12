-- The trial leads were removed to be loaded again: lead numbers start from 1. Only when there is no lead at all.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Lead") THEN
    PERFORM setval(pg_get_serial_sequence('"Lead"', 'leadNo'), 1, false);
  END IF;
END $$;
