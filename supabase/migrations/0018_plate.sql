-- Bracket B (plate): a separate bracket for those who didn't reach the playoff (SPEC 5.6).
alter table public.tournaments
  add column plate boolean not null default false,
  -- one set of rules for the whole bracket: {"match_format": "best_of_three", "game_target": 15, "balance": true, "balance_cap": 21}
  add column plate_settings jsonb;

alter table public.matches drop constraint if exists matches_stage_check;
alter table public.matches
  add constraint matches_stage_check check (stage in ('group', 'playoff', 'plate'));
