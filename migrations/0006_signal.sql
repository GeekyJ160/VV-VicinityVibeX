-- Vicinity Signal: opt-in, time-boxed intent aura (greenlight/golden-hour/afterglow/off)
alter table profiles add column if not exists signal_intent text not null default 'off';
alter table profiles add column if not exists signal_until timestamptz;
alter table profiles add column if not exists signal_note text not null default '';

-- Demo signals on seed profiles only (labeled is_seed in UI), refreshed on migrate.
update profiles set signal_intent = 'greenlight', signal_until = now() + interval '30 days', signal_note = 'Film, then tacos?' where user_id in ('seed-maya','seed-jordan','seed-nia');
update profiles set signal_intent = 'golden-hour', signal_until = now() + interval '30 days', signal_note = 'Out for the night, open to a spark' where user_id in ('seed-sofia','seed-ren','seed-jayce','seed-priya');
update profiles set signal_intent = 'afterglow', signal_until = now() + interval '30 days', signal_note = 'Partnered — here for rooms and events' where user_id in ('seed-amara','seed-lina');
