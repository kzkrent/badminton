-- General rules shown in the regulations of every tournament (SPEC 7a): one row, edited by the owner.
create table public.regulations (
  id         smallint primary key default 1 check (id = 1),
  -- one rule per line; null = the default text from the code
  general_ru text,
  general_en text,
  updated_at timestamptz not null default now()
);

alter table public.regulations enable row level security;
grant select on public.regulations to anon, authenticated;
grant insert, update on public.regulations to authenticated;

create policy "regulations: everyone reads" on public.regulations for select to anon, authenticated
  using (true);
create policy "regulations: owner adds" on public.regulations for insert to authenticated
  with check (public.is_owner());
create policy "regulations: owner edits" on public.regulations for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
