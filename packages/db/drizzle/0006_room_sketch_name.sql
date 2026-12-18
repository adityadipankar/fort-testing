ALTER TABLE "rooms" ADD COLUMN "sketch_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Name existing sketches: the project's initials (first letter of each word, up to 4) and a serial in order of creation.
UPDATE "rooms" AS r SET "sketch_name" = n.initials || ' Sketch ' || lpad(n.serial::text, 2, '0')
FROM (
  SELECT r2.id,
    row_number() OVER (PARTITION BY r2.project_id ORDER BY r2.created_at, r2.id) AS serial,
    coalesce(nullif((
      SELECT string_agg(upper(left(w, 1)), '' ORDER BY ord)
      FROM regexp_split_to_table(p.name, '[^[:alnum:]]+') WITH ORDINALITY AS t(w, ord)
      WHERE w <> '' AND ord <= 4
    ), ''), 'P') AS initials
  FROM "rooms" r2 JOIN "projects" p ON p.id = r2.project_id
) AS n
WHERE r.id = n.id AND r."sketch_name" = '';
