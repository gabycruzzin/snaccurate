-- Lets your own foods be counted (1 slice, 1 piece) when the label gives no weight.
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- (supabase/schema.sql already includes this, so new projects don't need it.)

-- serving_unit 'serving' means one serving has no known weight: serving_amount is 1 and
-- serving_label names what you count, e.g. "slice".
alter table public.custom_foods drop constraint if exists custom_foods_serving_unit_check;
alter table public.custom_foods add constraint custom_foods_serving_unit_check
  check (serving_unit in ('g', 'ml', 'serving'));
