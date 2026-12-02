-- MANSONDUMERD · 0001 · Partidas en la nube, perfiles, secretos de recuperación y límites de intentos.
-- Plan 001 §4. Se aplica con `npx supabase@3.5.0 db push --remote=IDENTIFICADOR` (GUIA-ESTEBAN paso 4),
-- nunca pegándolo en el SQL Editor.
--
-- Permisos: no se confía en los automáticos de Supabase. Se revoca todo a public, anon y authenticated y se
-- concede solo lo necesario:
--   authenticated: SELECT de sus filas en saves y profiles (RLS) y EXECUTE de save_put y save_delete.
--   service_role:  SELECT, INSERT, UPDATE, DELETE en las 4 tablas y EXECUTE de attempt_hit y revoke_sessions.
-- Ningún INSERT/UPDATE/DELETE directo para anon ni authenticated: las partidas cambian solo con las funciones.

-- ---------------------------------------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------------------------------------

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  created_at timestamptz not null default now()
);

create table public.account_secrets (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  recovery_hash bytea not null,
  updated_at    timestamptz not null default now()
);

create table public.auth_attempts (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);

create table public.saves (
  id         uuid primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  mode       text not null default 'solo' check (mode in ('solo', 'coop')),
  slot       smallint not null check (slot between 1 and 3),
  name       text not null check (char_length(name) between 1 and 20),
  rev        bigint not null check (rev >= 1),
  data       jsonb not null,
  summary    jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Una sola partida viva por usuario, modo y ranura (las borradas quedan como marca y no cuentan)
create unique index saves_live_slot on public.saves (user_id, mode, slot) where deleted_at is null;
create index saves_user on public.saves (user_id);
create index auth_attempts_window on public.auth_attempts (window_start);

-- ---------------------------------------------------------------------------------------------------------
-- RLS: activada en las 4 tablas. Sin política = nadie (salvo service_role, que la salta).
-- ---------------------------------------------------------------------------------------------------------

alter table public.profiles        enable row level security;
alter table public.account_secrets enable row level security;
alter table public.auth_attempts   enable row level security;
alter table public.saves           enable row level security;

create policy profiles_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy saves_own on public.saves
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------------------
-- save_put: guarda una partida individual con control de versión.
--   p_base_rev = 0 crea; si la versión no coincide -> {"status":"conflict","rev":n,"deleted":bool}.
--   Reintento tras respuesta perdida: si datos, nombre y ranura ya son iguales -> {"status":"ok","rev":actual}.
--   Ranura ocupada por otra partida viva -> conflicto. Un id de otro usuario -> el mismo error que uno inexistente.
--   p_data llega como texto para medir exactamente los bytes del JSON que envía el juego (máx. 131072).
-- Errores: 'session' (sin sesión) o 'invalid' (datos no válidos o partida ajena/inexistente).
-- ---------------------------------------------------------------------------------------------------------

create function public.save_put(
  p_id uuid, p_slot smallint, p_name text, p_base_rev bigint, p_data text, p_summary jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_data jsonb;
  v_row  public.saves%rowtype;
begin
  if v_uid is null then
    raise exception 'session';
  end if;
  if p_id is null or p_slot is null or p_slot not between 1 and 3
     or p_name is null or char_length(p_name) not between 1 and 20 or p_name <> btrim(p_name)
     or p_base_rev is null or p_base_rev < 0
     or p_data is null or octet_length(p_data) > 131072
     or (p_summary is not null and (jsonb_typeof(p_summary) <> 'object' or octet_length(p_summary::text) > 2048)) then
    raise exception 'invalid';
  end if;
  begin
    v_data := p_data::jsonb;
  exception when others then
    raise exception 'invalid';
  end;
  if jsonb_typeof(v_data) <> 'object' then
    raise exception 'invalid';
  end if;

  select * into v_row from public.saves where id = p_id for update;

  if found then
    -- Partida de otro usuario o del cooperativo: indistinguible de una que no existe
    if v_row.user_id <> v_uid or v_row.mode <> 'solo' then
      raise exception 'invalid';
    end if;
    if v_row.deleted_at is not null then
      return jsonb_build_object('status', 'conflict', 'rev', v_row.rev, 'deleted', true);
    end if;
    if v_row.data = v_data and v_row.name = p_name and v_row.slot = p_slot then
      return jsonb_build_object('status', 'ok', 'rev', v_row.rev);
    end if;
    if v_row.rev <> p_base_rev then
      return jsonb_build_object('status', 'conflict', 'rev', v_row.rev, 'deleted', false);
    end if;
    begin
      update public.saves
         set slot = p_slot, name = p_name, rev = v_row.rev + 1, data = v_data, summary = p_summary,
             updated_at = now()
       where id = p_id;
    exception when unique_violation then
      -- cambiar de ranura a una ocupada por otra partida viva
      return jsonb_build_object('status', 'conflict', 'rev', v_row.rev, 'deleted', false);
    end;
    return jsonb_build_object('status', 'ok', 'rev', v_row.rev + 1);
  end if;

  -- No existe (para este usuario): solo se crea partiendo de la versión 0
  if p_base_rev <> 0 then
    raise exception 'invalid';
  end if;
  begin
    insert into public.saves (id, user_id, mode, slot, name, rev, data, summary)
    values (p_id, v_uid, 'solo', p_slot, p_name, 1, v_data, p_summary);
  exception when unique_violation then
    -- Otra petición creó el mismo id a la vez, o la ranura ya tiene otra partida viva
    select * into v_row from public.saves where id = p_id;
    if found and (v_row.user_id <> v_uid or v_row.mode <> 'solo') then
      raise exception 'invalid';
    end if;
    if found and v_row.deleted_at is null and v_row.data = v_data and v_row.name = p_name and v_row.slot = p_slot then
      return jsonb_build_object('status', 'ok', 'rev', v_row.rev);
    end if;
    return jsonb_build_object('status', 'conflict', 'rev', coalesce(v_row.rev, 0),
                              'deleted', coalesce(v_row.deleted_at is not null, false));
  end;
  return jsonb_build_object('status', 'ok', 'rev', 1);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- save_delete: borra una partida individual dejando marca (deleted_at) y sube la versión.
--   Versión distinta -> conflicto. Ya borrada -> ok con su versión (repetir no falla).
-- ---------------------------------------------------------------------------------------------------------

create function public.save_delete(p_id uuid, p_base_rev bigint) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.saves%rowtype;
begin
  if v_uid is null then
    raise exception 'session';
  end if;
  if p_id is null or p_base_rev is null or p_base_rev < 0 then
    raise exception 'invalid';
  end if;
  select * into v_row from public.saves where id = p_id for update;
  if not found or v_row.user_id <> v_uid or v_row.mode <> 'solo' then
    raise exception 'invalid';
  end if;
  if v_row.deleted_at is not null then
    return jsonb_build_object('status', 'ok', 'rev', v_row.rev);
  end if;
  if v_row.rev <> p_base_rev then
    return jsonb_build_object('status', 'conflict', 'rev', v_row.rev, 'deleted', false);
  end if;
  update public.saves
     set deleted_at = now(), rev = v_row.rev + 1, data = '{}'::jsonb, summary = null, updated_at = now()
   where id = p_id;
  return jsonb_build_object('status', 'ok', 'rev', v_row.rev + 1);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- attempt_hit: cuenta un intento en la ventana actual y dice si sigue dentro del límite. Atómica.
-- Purga las ventanas de más de 24 h. Solo service_role (la llama la función account).
-- ---------------------------------------------------------------------------------------------------------

create function public.attempt_hit(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits   integer;
begin
  if p_key is null or p_limit is null or p_seconds is null or p_seconds < 1 then
    raise exception 'invalid';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds);
  insert into public.auth_attempts as a (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = a.hits + 1
  returning hits into v_hits;
  delete from public.auth_attempts where window_start < now() - interval '24 hours';
  return v_hits <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- revoke_sessions: cierra todas las sesiones de un usuario (el refresco deja de servir al momento;
-- un token de acceso ya emitido puede valer hasta su caducidad, 1 h: verificacion.md §3). Solo service_role.
-- ---------------------------------------------------------------------------------------------------------

create function public.revoke_sessions(p_user uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    raise exception 'invalid';
  end if;
  delete from auth.sessions where user_id = p_user;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Permisos explícitos
-- ---------------------------------------------------------------------------------------------------------

revoke all on table public.profiles, public.account_secrets, public.auth_attempts, public.saves
  from public, anon, authenticated;
grant select on table public.profiles, public.saves to authenticated;
grant select, insert, update, delete
  on table public.profiles, public.account_secrets, public.auth_attempts, public.saves to service_role;

revoke all on function public.save_put(uuid, smallint, text, bigint, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.save_delete(uuid, bigint) from public, anon, authenticated, service_role;
revoke all on function public.attempt_hit(text, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.revoke_sessions(uuid) from public, anon, authenticated, service_role;

grant execute on function public.save_put(uuid, smallint, text, bigint, text, jsonb) to authenticated;
grant execute on function public.save_delete(uuid, bigint) to authenticated;
grant execute on function public.attempt_hit(text, integer, integer) to service_role;
grant execute on function public.revoke_sessions(uuid) to service_role;
