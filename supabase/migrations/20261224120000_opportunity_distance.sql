-- How far each opportunity is from the comedian's home city, in driving miles, set by the scout.
-- Until now the scout wrote it into the location text ("Boulder, CO (28 mi)") and the app read it
-- back out; a number can be sorted on reliably. Null for online opportunities or when unknown.
alter table public.opportunities
  add column distance_miles numeric(7,1) check (distance_miles >= 0 and distance_miles <= 20000);

-- Carry over the miles already written into location, so nothing saved so far loses its distance.
-- Same pattern the app used ("28 mi", "1,030 miles"); \y is a word boundary in Postgres regex.
update public.opportunities target
set distance_miles = parsed.miles
from (
  select id, replace((regexp_match(location, '(\d[\d,]*(?:\.\d+)?)\s*(?:mi|miles?)\y', 'i'))[1], ',', '')::numeric as miles
  from public.opportunities
  where location ~* '\d[\d,]*(?:\.\d+)?\s*(?:mi|miles?)\y'
) parsed
where target.id = parsed.id and target.distance_miles is null and parsed.miles <= 20000;
