-- Playoff pairs known in advance from group places (A1–B4), instead of seeding by results (SPEC 5.6).
alter table public.tournaments add column fixed_bracket boolean not null default false;
