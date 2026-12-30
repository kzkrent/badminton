-- Royal tournaments weigh 0.25 by default: every short game counts as a match (SPEC 5.7, 8).
-- Admins still can't choose a weight; for them the default follows the tournament type.
create or replace function public.guard_rating_weight()
returns trigger language plpgsql as $$
declare
  new_default numeric := case when new.type = 'royal' then 0.25 else 1 end;
begin
  -- auth.uid() is null in the SQL editor / service context: allowed.
  if auth.uid() is null or public.is_owner() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.rating_weight <> 1 then
      raise exception 'only the owner can change rating_weight';
    end if;
    new.rating_weight := new_default;
    return new;
  end if;
  if new.rating_weight is distinct from old.rating_weight then
    raise exception 'only the owner can change rating_weight';
  end if;
  -- Type switched before the start: move the default along, but keep a weight the owner has set.
  if new.type is distinct from old.type
    and old.status in ('draft', 'announced')
    and old.rating_weight = (case when old.type = 'royal' then 0.25 else 1 end) then
    new.rating_weight := new_default;
  end if;
  return new;
end $$;
