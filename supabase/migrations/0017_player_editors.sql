-- The owner can let selected admins edit player cards (except the starting rating; deleting stays owner-only).

alter table public.staff add column can_edit_players boolean not null default false;

create policy "staff: owner updates admins" on public.staff for update to authenticated
  using (public.is_owner() and role = 'admin')
  with check (public.is_owner() and role = 'admin');

create or replace function public.can_edit_players()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select role = 'owner' or can_edit_players from public.staff where email = lower(auth.jwt() ->> 'email')),
    false)
$$;

drop policy "players: owner edits" on public.players;
create policy "players: editors edit" on public.players for update to authenticated
  using (public.can_edit_players()) with check (public.can_edit_players());

-- Elo is recomputed from the starting rating, so only the owner may change it on an existing player.
create or replace function public.guard_player_rating()
returns trigger language plpgsql as $$
begin
  -- auth.uid() is null in the SQL editor / service context: allowed.
  if auth.uid() is not null and not public.is_owner() and new.rating is distinct from old.rating then
    raise exception 'only the owner can change the starting rating';
  end if;
  return new;
end $$;

create trigger players_guard_rating before update on public.players
  for each row execute function public.guard_player_rating();

-- Replacing a photo removes the old file.
drop policy "player-photos: owner updates" on storage.objects;
drop policy "player-photos: owner deletes" on storage.objects;
create policy "player-photos: editors read" on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and public.can_edit_players());
create policy "player-photos: editors update" on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and public.can_edit_players());
create policy "player-photos: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and public.can_edit_players());

-- Who changed a card last. A separate table, because public.players is readable by everyone.
create table public.player_edits (
  player_id uuid primary key references public.players on delete cascade,
  edited_by text not null,
  edited_at timestamptz not null default now()
);

alter table public.player_edits enable row level security;
revoke all on public.player_edits from anon, authenticated;
grant select on public.player_edits to authenticated;

create policy "player_edits: staff reads" on public.player_edits for select to authenticated
  using (public.is_staff());

create or replace function public.log_player_edit()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_email text := lower(auth.jwt() ->> 'email');
begin
  if v_email is not null then
    insert into public.player_edits (player_id, edited_by) values (new.id, v_email)
      on conflict (player_id) do update set edited_by = excluded.edited_by, edited_at = now();
  end if;
  return null;
end $$;

create trigger players_log_edit after insert or update on public.players
  for each row execute function public.log_player_edit();
