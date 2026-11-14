-- Saved meals. Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- (supabase/schema.sql already includes this, so new projects don't need it.)

-- Meals you save from the diary (e.g. your usual breakfast), to log again in one tap.
-- items: the foods as they were logged, without a day or meal: [{name, grams, unit, servings, kcal, protein, carbs, fat}, ...]
create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  created_at timestamptz not null default now()
);
alter table public.saved_meals enable row level security;
drop policy if exists "own saved meals" on public.saved_meals;
create policy "own saved meals" on public.saved_meals
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
