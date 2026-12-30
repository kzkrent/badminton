-- Table points and tie-break order per tournament, draw of lots, withdrawals (SPEC 5.4, 6.2, 6.3).
alter table public.tournaments
  -- {"win20": 3, "win21": 2, "loss12": 1, "draw11": 1}; null = these defaults
  add column scoring    jsonb,
  -- ordered list of "h2h", "diff", "scored", "conceded"; null = ["h2h", "diff", "conceded"]
  add column tie_breaks jsonb;

alter table public.participants
  add column withdrawn boolean not null default false,
  -- draw of lots among fully tied participants: 1 = highest
  add column lot       smallint;

-- The walkover was set automatically because a participant withdrew.
alter table public.matches add column withdrawal boolean not null default false;
