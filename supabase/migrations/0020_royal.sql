-- Royal format: individual tournament with rotating partners (SPEC 5.7).
alter table public.tournaments drop constraint if exists tournaments_type_check;
alter table public.tournaments
  add constraint tournaments_type_check check (type in ('league', 'groups_playoff', 'royal'));

-- Partners in royal games: home_id + home2_id play away_id + away2_id. tour = round, group_no = court.
alter table public.matches
  add column home2_id uuid references public.participants on delete cascade,
  add column away2_id uuid references public.participants on delete cascade;

-- royal = a game on court, royal_tie = a short singles game that settles a tie on the court.
alter table public.matches drop constraint if exists matches_stage_check;
alter table public.matches
  add constraint matches_stage_check check (stage in ('group', 'playoff', 'plate', 'royal', 'royal_tie'));

-- Two people pressing the same button at once must not create the round twice.
create unique index matches_royal_unique on public.matches (tournament_id, stage, tour, group_no, slot)
  where stage in ('royal', 'royal_tie');
