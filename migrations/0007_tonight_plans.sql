-- Tonight-plan matching: match on a plan, not a profile.
-- Neighborhood-level only (no address/pin columns by design), intent-honest
-- (afterglow = partnered, vibes/events only), expiring windows.
create table if not exists tonight_plans (
  id text primary key,
  user_id text not null,
  intent text not null check (intent in ('greenlight', 'golden-hour', 'afterglow')),
  title text not null,
  neighborhood text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  expires_at timestamptz not null,
  vibe_tags jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (expires_at <= ends_at)
);

create table if not exists tonight_plan_interests (
  plan_id text not null references tonight_plans (id) on delete cascade,
  user_id text not null,
  status text not null default 'interested'
    check (status in ('interested', 'accepted', 'declined')),
  chat_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create index if not exists tonight_plans_active_idx
  on tonight_plans (status, expires_at);
create index if not exists tonight_plans_user_idx
  on tonight_plans (user_id, created_at desc);
create index if not exists tonight_plan_interests_user_idx
  on tonight_plan_interests (user_id, status);

-- Demo plans on seed profiles only, labeled is_demo in the UI and
-- refreshed on migrate so they never present as stale real plans.
insert into tonight_plans (
  id, user_id, intent, title, neighborhood,
  starts_at, ends_at, expires_at, vibe_tags, status, is_demo
) values
  ('demo-plan-maya', 'seed-maya', 'greenlight',
   'Film in Deep Ellum, tacos after', 'Deep Ellum',
   now() + interval '1 hour', now() + interval '4 hours',
   now() + interval '4 hours', '["film","tacos"]'::jsonb, 'active', true),
  ('demo-plan-sofia', 'seed-sofia', 'golden-hour',
   'Patio plate in Bishop Arts, early night', 'Bishop Arts',
   now() + interval '30 minutes', now() + interval '3 hours',
   now() + interval '3 hours', '["patio","supper"]'::jsonb, 'active', true),
  ('demo-plan-amara', 'seed-amara', 'afterglow',
   'Partnered — gallery walk and supper, vibes only', 'Oak Cliff',
   now() + interval '1 hour', now() + interval '3 hours',
   now() + interval '3 hours', '["gallery","supper"]'::jsonb, 'active', true)
on conflict (id) do update set
  starts_at = excluded.starts_at,
  ends_at = excluded.ends_at,
  expires_at = excluded.expires_at,
  status = 'active';
