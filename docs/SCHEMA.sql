-- ClearBelow 4D SIMOPS Core Schema (Amplify Gen 3 Postgres 17 — Zero PostGIS)
create extension if not exists "btree_gist" with schema extensions cascade;
create extension if not exists "pgcrypto" with schema extensions cascade;

create schema if not exists private;

-- 1. Plant Units (4-Deck Industrial Units)
create table public.units (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique,
  name           text not null,
  description    text not null default '',
  width_m        double precision not null default 40.0 check (width_m > 0 and width_m <= 500),
  depth_m        double precision not null default 40.0 check (depth_m > 0 and depth_m <= 500),
  deck_heights_m double precision[] not null default array[0.0, 4.7, 9.4, 14.1],
  wind_deg       double precision not null default 315.0 check (wind_deg >= 0 and wind_deg < 360),
  wind_speed_kt  double precision not null default 12.0 check (wind_speed_kt >= 0 and wind_speed_kt <= 100),
  chain_head     text not null default 'GENESIS',
  is_public      boolean not null default false,
  is_ephemeral   boolean not null default false,
  owner_id       text references auth."user"(id) on delete cascade,
  created_at     timestamptz not null default now()
);

create index units_owner_idx on public.units (owner_id);
create index units_public_idx on public.units (is_public) where is_public = true;
create index units_ephemeral_idx on public.units (created_at) where is_ephemeral = true;

-- 2. Hazard Incompatibility Rules (N x N Matrix)
create table public.hazard_rules (
  id             text primary key,
  hazard_a       text not null,
  hazard_b       text not null,
  is_symmetric   boolean not null default false,
  severity       text not null default 'CRITICAL' check (severity in ('CRITICAL', 'HIGH', 'MEDIUM')),
  csb_reference  text not null default '',
  description    text not null
);

-- 3. Permits (PTW Shift Board rows)
create table public.permits (
  id               uuid primary key default gen_random_uuid(),
  unit_id          uuid not null references public.units(id) on delete cascade,
  ptw_code         text not null,
  title            text not null,
  contractor       text not null,
  hazard_type      text not null check (hazard_type in (
    'IGNITION', 'FLAMMABLE_OPEN', 'CRANE_LIFT', 'RADIOGRAPHY', 'CONFINED_SPACE', 'COLD_WORK', 'SCAFFOLD'
  )),
  deck_index       int not null check (deck_index >= 0 and deck_index <= 10),
  x_m              double precision not null,
  y_m              double precision not null,
  radius_m         double precision not null default 3.0 check (radius_m > 0 and radius_m <= 50),
  z_bottom_m       double precision not null,
  z_top_m          double precision not null,
  fire_blanket_z_m double precision,
  plume_length_m   double precision not null default 0.0 check (plume_length_m >= 0 and plume_length_m <= 100),
  plume_half_w0_m  double precision not null default 1.2,
  plume_half_w1_m  double precision not null default 4.5,
  work_window      tstzrange not null,
  status           text not null default 'ACTIVE' check (status in ('DRAFT', 'ACTIVE', 'AUTO_SUSPENDED', 'COMPLETED')),
  owner_id         text references auth."user"(id) on delete cascade,
  updated_tokens_at timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  constraint permits_z_valid check (z_top_m > z_bottom_m),
  constraint permits_window_valid check (not isempty(work_window))
);

create index permits_unit_idx on public.permits (unit_id);
create index permits_owner_idx on public.permits (owner_id);

-- 4. Normalized 4D Conflict Tokens (ACID Exclusion Engine — Zero Write-Skew!)
-- Asymmetric rules: side A vs side B blocked (role_side WITH <>)
-- Symmetric rules: permit_id A vs permit_id B blocked (permit_id WITH <>)
create table public.permit_conflict_tokens (
  id           bigint generated always as identity primary key,
  unit_id      uuid not null references public.units(id) on delete cascade,
  permit_id    uuid not null references public.permits(id) on delete cascade,
  rule_id      text not null references public.hazard_rules(id) on delete cascade,
  is_symmetric boolean not null,
  role_side    text not null check (role_side in ('A', 'B', 'S')),
  cell_index   int not null default 0,
  xy_box       box not null,
  z_envelope   numrange not null,
  work_window  tstzrange not null,
  constraint pct_asym_4d_excl exclude using gist (
    unit_id with =,
    rule_id with =,
    role_side with <>,
    xy_box with &&,
    z_envelope with &&,
    work_window with &&
  ) where (not is_symmetric),
  constraint pct_sym_4d_excl exclude using gist (
    unit_id with =,
    rule_id with =,
    permit_id with <>,
    xy_box with &&,
    z_envelope with &&,
    work_window with &&
  ) where (is_symmetric)
);

create index pct_unit_idx on public.permit_conflict_tokens (unit_id);
create index pct_permit_idx on public.permit_conflict_tokens (permit_id);
create index pct_rule_idx on public.permit_conflict_tokens (rule_id);

-- 5. Tamper-Evident Audit Chain (pgcrypto SHA-256)
create table public.audit_events (
  id          bigint generated always as identity primary key,
  unit_id     uuid not null references public.units(id) on delete cascade,
  event_type  text not null,
  payload     jsonb not null default '{}'::jsonb,
  prev_hash   text not null,
  event_hash  text not null,
  actor_id    text,
  created_at  timestamptz not null default now()
);

create index audit_events_unit_idx on public.audit_events (unit_id, id desc);

-- Helper: Pure-SQL Wind-Plume 8-Cell Discretization (box array)
-- Blowing FROM wind_deg -> downwind vector is (sin(wind_deg+180), cos(wind_deg+180)) in map coords
create or replace function public.build_hazard_boxes(
  p_x double precision,
  p_y double precision,
  p_radius double precision,
  p_plume_len double precision,
  p_w0 double precision,
  p_w1 double precision,
  p_wind_deg double precision,
  p_cells int default 8
) returns box[]
language sql
immutable
set search_path = ''
as $$
  with params as (
    select
      radians(p_wind_deg + 180.0) as rad,
      1e-5::double precision as eps
  ),
  base as (
    select
      sin(rad) as dx,
      cos(rad) as dy,
      eps
    from params
  )
  select case
    when p_plume_len <= 0 then
      array[
        box(
          point(p_x - greatest(p_radius - eps, 0.01), p_y - greatest(p_radius - eps, 0.01)),
          point(p_x + greatest(p_radius - eps, 0.01), p_y + greatest(p_radius - eps, 0.01))
        )
      ]
    else (
      select array_agg(
        box(
          point(cx - half_w, cy - half_w),
          point(cx + half_w, cy + half_w)
        ) order by i
      )
      from (
        select
          i,
          p_x + dx * p_plume_len * ((i - 0.5) / p_cells::double precision) as cx,
          p_y + dy * p_plume_len * ((i - 0.5) / p_cells::double precision) as cy,
          greatest((p_w0 + (p_w1 - p_w0) * ((i - 0.5) / p_cells::double precision)) - eps, 0.1) as half_w
        from base, generate_series(1, p_cells) as i
      ) s
    )
  end
  from base;
$$;

-- Helper: Pure-SQL 2D SAT (Separating Axis Theorem) intersection between axis-aligned box & rotated plume trapezoid
create or replace function public.sat_box_intersects_plume(
  p_bx double precision, p_by double precision, p_br double precision,
  p_px double precision, p_py double precision, p_plen double precision,
  p_w0 double precision, p_w1 double precision, p_wind_deg double precision
) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  rad double precision := radians(p_wind_deg + 180.0);
  dx double precision := sin(rad);
  dy double precision := cos(rad);
  nx double precision := -dy;
  ny double precision := dx;
  -- Plume 4 corners (trapezoid)
  tx double precision := p_px + dx * p_plen;
  ty double precision := p_py + dy * p_plen;
  pxs double precision[] := array[
    p_px + nx * p_w0, tx + nx * p_w1, tx - nx * p_w1, p_px - nx * p_w0
  ];
  pys double precision[] := array[
    p_py + ny * p_w0, ty + ny * p_w1, ty - ny * p_w1, p_py - ny * p_w0
  ];
  -- Box 4 corners
  bxs double precision[] := array[p_bx - p_br, p_bx + p_br, p_bx + p_br, p_bx - p_br];
  bys double precision[] := array[p_by - p_br, p_by - p_br, p_by + p_br, p_by + p_br];
  -- Candidate separating axes: box X/Y + plume 4 edge normals
  ax double precision[];
  ay double precision[];
  i int;
  j int;
  ex double precision;
  ey double precision;
  len double precision;
  min_a double precision; max_a double precision;
  min_b double precision; max_b double precision;
  proj double precision;
begin
  if p_plen <= 0 then
    return abs(p_bx - p_px) < (p_br + p_w0) and abs(p_by - p_py) < (p_br + p_w0);
  end if;

  ax := array[1.0, 0.0];
  ay := array[0.0, 1.0];

  for i in 1..4 loop
    j := case when i = 4 then 1 else i + 1 end;
    ex := pxs[j] - pxs[i];
    ey := pys[j] - pys[i];
    len := sqrt(ex * ex + ey * ey);
    if len > 1e-9 then
      ax := array_append(ax, -ey / len);
      ay := array_append(ay,  ex / len);
    end if;
  end loop;

  for i in 1..array_length(ax, 1) loop
    min_a := 1e18; max_a := -1e18;
    min_b := 1e18; max_b := -1e18;
    for j in 1..4 loop
      proj := bxs[j] * ax[i] + bys[j] * ay[i];
      if proj < min_a then min_a := proj; end if;
      if proj > max_a then max_a := proj; end if;
      proj := pxs[j] * ax[i] + pys[j] * ay[i];
      if proj < min_b then min_b := proj; end if;
      if proj > max_b then max_b := proj; end if;
    end loop;
    if max_a <= min_b or max_b <= min_a then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- Trigger: Synchronize permit_conflict_tokens whenever an ACTIVE permit is inserted/updated
create or replace function private.sync_permit_tokens()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wind_deg double precision;
  v_z_bot double precision;
  v_z_env numrange;
  v_boxes box[];
  v_box box;
  v_idx int;
  r record;
begin
  delete from public.permit_conflict_tokens where permit_id = new.id;

  if new.status <> 'ACTIVE' then
    return new;
  end if;

  select wind_deg into v_wind_deg from public.units where id = new.unit_id;
  v_z_bot := coalesce(new.fire_blanket_z_m, new.z_bottom_m);
  v_z_env := numrange(v_z_bot::numeric, new.z_top_m::numeric, '[)');
  v_boxes := public.build_hazard_boxes(
    new.x_m, new.y_m, new.radius_m,
    new.plume_length_m, new.plume_half_w0_m, new.plume_half_w1_m,
    v_wind_deg, 8
  );

  for r in
    select id, hazard_a, hazard_b, is_symmetric
    from public.hazard_rules
    where hazard_a = new.hazard_type or hazard_b = new.hazard_type
  loop
    v_idx := 0;
    foreach v_box in array v_boxes loop
      v_idx := v_idx + 1;
      insert into public.permit_conflict_tokens (
        unit_id, permit_id, rule_id, is_symmetric, role_side, cell_index,
        xy_box, z_envelope, work_window
      ) values (
        new.unit_id,
        new.id,
        r.id,
        r.is_symmetric,
        case
          when r.is_symmetric then 'S'
          when r.hazard_a = new.hazard_type then 'A'
          else 'B'
        end,
        v_idx,
        v_box,
        v_z_env,
        new.work_window
      );
    end loop;
  end loop;

  return new;
end;
$$;

create trigger trg_permits_sync_tokens
after insert or update on public.permits
for each row execute function private.sync_permit_tokens();

-- Helper: Tamper-evident hash chain append (serialized via FOR UPDATE on unit row)
create or replace function private.append_audit_event(
  p_unit_id uuid,
  p_event_type text,
  p_payload jsonb,
  p_actor_id text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
  v_next text;
begin
  select chain_head into v_prev
  from public.units
  where id = p_unit_id
  for update;

  v_next := encode(
    extensions.digest(
      v_prev || '|' || p_event_type || '|' || p_payload::text || '|' || now()::text,
      'sha256'
    ),
    'hex'
  );

  insert into public.audit_events (unit_id, event_type, payload, prev_hash, event_hash, actor_id)
  values (p_unit_id, p_event_type, p_payload, v_prev, v_next, p_actor_id);

  update public.units set chain_head = v_next where id = p_unit_id;
  return v_next;
end;
$$;

-- RPC 1 (Zero-Write STABLE): Live 4D Wind/Mitigation Clash Simulation (anon + authenticated)
create or replace function public.simulate_unit_clashes(
  p_unit_id uuid,
  p_wind_deg double precision,
  p_fire_blanket_permit_id uuid default null,
  p_fire_blanket_z_m double precision default null
) returns table (
  rule_id text,
  severity text,
  permit_a_id uuid,
  permit_a_code text,
  permit_b_id uuid,
  permit_b_code text,
  sat_core_hit boolean,
  gist_buffer_hit boolean,
  z_overlap numrange,
  t_overlap tstzrange
)
language sql
stable
set search_path = ''
as $$
  with eff_permits as (
    select
      p.*,
      numrange(
        coalesce(
          case when p.id = p_fire_blanket_permit_id then p_fire_blanket_z_m else p.fire_blanket_z_m end,
          p.z_bottom_m
        )::numeric,
        p.z_top_m::numeric,
        '[)'
      ) as z_env,
      public.build_hazard_boxes(
        p.x_m, p.y_m, p.radius_m,
        p.plume_length_m, p.plume_half_w0_m, p.plume_half_w1_m,
        p_wind_deg, 8
      ) as boxes
    from public.permits p
    join public.units u on u.id = p.unit_id
    where p.unit_id = p_unit_id
      and p.status = 'ACTIVE'
      and (u.is_public = true or u.owner_id = (select auth.uid()))
  ),
  pairs as (
    select
      r.id as rule_id,
      r.severity,
      a.id as permit_a_id,
      a.ptw_code as permit_a_code,
      b.id as permit_b_id,
      b.ptw_code as permit_b_code,
      a.z_env * b.z_env as z_overlap,
      a.work_window * b.work_window as t_overlap,
      exists (
        select 1
        from unnest(a.boxes) as ba, unnest(b.boxes) as bb
        where ba && bb
      ) as gist_buffer_hit,
      case
        when b.plume_length_m > 0 then
          public.sat_box_intersects_plume(a.x_m, a.y_m, a.radius_m, b.x_m, b.y_m, b.plume_length_m, b.plume_half_w0_m, b.plume_half_w1_m, p_wind_deg)
        when a.plume_length_m > 0 then
          public.sat_box_intersects_plume(b.x_m, b.y_m, b.radius_m, a.x_m, a.y_m, a.plume_length_m, a.plume_half_w0_m, a.plume_half_w1_m, p_wind_deg)
        else
          abs(a.x_m - b.x_m) < (a.radius_m + b.radius_m) and abs(a.y_m - b.y_m) < (a.radius_m + b.radius_m)
      end as sat_core_hit
    from eff_permits a
    join eff_permits b on a.id < b.id
    join public.hazard_rules r on (
      (r.hazard_a = a.hazard_type and r.hazard_b = b.hazard_type)
      or (r.hazard_a = b.hazard_type and r.hazard_b = a.hazard_type)
    )
    where a.z_env && b.z_env
      and a.work_window && b.work_window
  )
  select
    rule_id, severity, permit_a_id, permit_a_code, permit_b_id, permit_b_code,
    sat_core_hit, gist_buffer_hit, z_overlap, t_overlap
  from pairs
  where gist_buffer_hit;
$$;

-- RPC 2 (Zero-Write STABLE): 360-degree 16-Sector Wind-Rose Vulnerability Scan (Single SQL Query)
create or replace function public.scan_wind_rose(
  p_unit_id uuid,
  p_fire_blanket_permit_id uuid default null,
  p_fire_blanket_z_m double precision default null
) returns table (
  sector_deg double precision,
  clash_count bigint,
  sat_core_clashes bigint
)
language sql
stable
set search_path = ''
as $$
  select
    s.deg,
    count(c.rule_id) as clash_count,
    count(*) filter (where c.sat_core_hit) as sat_core_clashes
  from (select (i * 22.5)::double precision as deg from generate_series(0, 15) as i) s
  left join lateral public.simulate_unit_clashes(
    p_unit_id, s.deg, p_fire_blanket_permit_id, p_fire_blanket_z_m
  ) c on true
  group by s.deg
  order by s.deg;
$$;

-- RPC 3 (Zero-Write STABLE): PG17 tstzmultirange Safe Time-Slot Solver
create or replace function public.find_safe_slots(
  p_unit_id uuid,
  p_permit_id uuid,
  p_wind_deg double precision,
  p_shift_start timestamptz,
  p_shift_end timestamptz,
  p_override_z_bottom double precision default null
) returns table (
  safe_window tstzrange,
  duration_minutes double precision
)
language sql
stable
set search_path = ''
as $$
  with target as (
    select
      p.*,
      (upper(p.work_window) - lower(p.work_window)) as dur,
      numrange(coalesce(p_override_z_bottom, p.fire_blanket_z_m, p.z_bottom_m)::numeric, p.z_top_m::numeric, '[)') as z_env,
      public.build_hazard_boxes(
        p.x_m, p.y_m, p.radius_m,
        p.plume_length_m, p.plume_half_w0_m, p.plume_half_w1_m,
        p_wind_deg, 8
      ) as boxes
    from public.permits p
    join public.units u on u.id = p.unit_id
    where p.id = p_permit_id
      and p.unit_id = p_unit_id
      and (u.is_public = true or u.owner_id = (select auth.uid()))
  ),
  blocked as (
    select coalesce(range_agg(o.work_window), '{}'::tstzmultirange) as busy
    from target t
    join public.permits o on o.unit_id = t.unit_id and o.id <> t.id and o.status = 'ACTIVE'
    join public.hazard_rules r on (
      (r.hazard_a = t.hazard_type and r.hazard_b = o.hazard_type)
      or (r.hazard_a = o.hazard_type and r.hazard_b = t.hazard_type)
    )
    where numrange(coalesce(o.fire_blanket_z_m, o.z_bottom_m)::numeric, o.z_top_m::numeric, '[)') && t.z_env
      and exists (
        select 1
        from unnest(t.boxes) as bt,
             unnest(public.build_hazard_boxes(
               o.x_m, o.y_m, o.radius_m, o.plume_length_m, o.plume_half_w0_m, o.plume_half_w1_m, p_wind_deg, 8
             )) as bo
        where bt && bo
      )
  ),
  free_ranges as (
    select unnest(tstzmultirange(tstzrange(p_shift_start, p_shift_end, '[)')) - b.busy) as rng, t.dur
    from blocked b, target t
  )
  select
    rng as safe_window,
    extract(epoch from (upper(rng) - lower(rng))) / 60.0 as duration_minutes
  from free_ranges
  where (upper(rng) - lower(rng)) >= dur
  order by lower(rng);
$$;

-- RPC 4 (Authenticated Workspace): Dynamic Wind Shift -> STOP_WORK Cascade + Token Resync + Hash Chain
create or replace function public.apply_wind_shift(
  p_unit_id uuid,
  p_new_wind_deg double precision
) returns table (
  suspended_permit_ids uuid[],
  audit_hash text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner text;
  v_is_public boolean;
  v_suspended uuid[];
  v_hash text;
begin
  select owner_id, is_public into v_owner, v_is_public
  from public.units
  where id = p_unit_id
  for update;

  if not found then
    raise exception 'Unit not found' using errcode = 'P0002';
  end if;

  if v_is_public or (v_owner is not null and v_owner <> (select auth.uid())) then
    if current_user not in ('amplify_admin', 'service_role', 'postgres') then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  end if;

  -- Identify permits exposed under the new wind direction
  select coalesce(array_agg(distinct permit_a_id), array[]::uuid[]) into v_suspended
  from public.simulate_unit_clashes(p_unit_id, p_new_wind_deg, null, null);

  -- Suspend exposed permits first so token resync never violates EXCLUDE
  if array_length(v_suspended, 1) > 0 then
    update public.permits
    set status = 'AUTO_SUSPENDED'
    where id = any(v_suspended);
  end if;

  -- Update wind and resync all remaining ACTIVE plume permits
  update public.units set wind_deg = p_new_wind_deg where id = p_unit_id;

  update public.permits
  set updated_tokens_at = now()
  where unit_id = p_unit_id and status = 'ACTIVE' and plume_length_m > 0;

  v_hash := private.append_audit_event(
    p_unit_id,
    'WIND_SHIFT_CASCADE',
    jsonb_build_object('wind_deg', p_new_wind_deg, 'suspended', v_suspended),
    coalesce((select auth.uid()), current_user)
  );

  return query select v_suspended, v_hash;
end;
$$;

-- RLS & Grants (Strict — ZERO anon write access!)
alter table public.units enable row level security;
alter table public.hazard_rules enable row level security;
alter table public.permits enable row level security;
alter table public.permit_conflict_tokens enable row level security;
alter table public.audit_events enable row level security;

create policy "hazard_rules_read_all" on public.hazard_rules for select to anon, authenticated using (true);

create policy "units_select_public_or_own" on public.units for select to anon, authenticated
  using (is_public = true or owner_id = (select auth.uid()));
create policy "units_insert_own" on public.units for insert to authenticated
  with check (owner_id = (select auth.uid()) and is_public = false and is_ephemeral = false);
create policy "units_update_own" on public.units for update to authenticated
  using (owner_id = (select auth.uid()) and is_public = false)
  with check (owner_id = (select auth.uid()) and is_public = false);
create policy "units_delete_own" on public.units for delete to authenticated
  using (owner_id = (select auth.uid()) and is_public = false);

create policy "permits_select_public_or_own" on public.permits for select to anon, authenticated
  using (unit_id in (select id from public.units where is_public = true or owner_id = (select auth.uid())));
create policy "permits_insert_own" on public.permits for insert to authenticated
  with check (owner_id = (select auth.uid()) and unit_id in (select id from public.units where owner_id = (select auth.uid()) and is_public = false));
create policy "permits_update_own" on public.permits for update to authenticated
  using (owner_id = (select auth.uid()) and unit_id in (select id from public.units where owner_id = (select auth.uid()) and is_public = false))
  with check (owner_id = (select auth.uid()) and unit_id in (select id from public.units where owner_id = (select auth.uid()) and is_public = false));
create policy "permits_delete_own" on public.permits for delete to authenticated
  using (owner_id = (select auth.uid()) and unit_id in (select id from public.units where owner_id = (select auth.uid()) and is_public = false));

create policy "pct_select_public_or_own" on public.permit_conflict_tokens for select to anon, authenticated
  using (unit_id in (select id from public.units where is_public = true or owner_id = (select auth.uid())));

create policy "audit_select_public_or_own" on public.audit_events for select to anon, authenticated
  using (unit_id in (select id from public.units where is_public = true or owner_id = (select auth.uid())));

grant select on public.hazard_rules, public.units, public.permits, public.permit_conflict_tokens, public.audit_events to anon, authenticated;
grant insert, update, delete on public.units, public.permits to authenticated;

revoke execute on function public.build_hazard_boxes(double precision, double precision, double precision, double precision, double precision, double precision, double precision, int) from public;
revoke execute on function public.sat_box_intersects_plume(double precision, double precision, double precision, double precision, double precision, double precision, double precision, double precision, double precision) from public;
revoke execute on function public.simulate_unit_clashes(uuid, double precision, uuid, double precision) from public;
revoke execute on function public.scan_wind_rose(uuid, uuid, double precision) from public;
revoke execute on function public.find_safe_slots(uuid, uuid, double precision, timestamptz, timestamptz, double precision) from public;
revoke execute on function public.apply_wind_shift(uuid, double precision) from public;

grant execute on function public.simulate_unit_clashes(uuid, double precision, uuid, double precision) to anon, authenticated;
grant execute on function public.scan_wind_rose(uuid, uuid, double precision) to anon, authenticated;
grant execute on function public.find_safe_slots(uuid, uuid, double precision, timestamptz, timestamptz, double precision) to anon, authenticated;
grant execute on function public.apply_wind_shift(uuid, double precision) to authenticated;
