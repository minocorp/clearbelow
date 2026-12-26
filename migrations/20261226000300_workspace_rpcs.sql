-- Personal Workspace RLS Helpers & Improved Wind-Shift Cascade
-- Supports Better Auth authenticated users cloning public CSB units into their own
-- RLS-isolated workspace (owner_id = auth.uid()), editing permits under live PG17 4D
-- GiST exclusion enforcement, and committing persistent wind shifts with SHA-256 audit.

alter table public.units
  add column if not exists template_slug text;

update public.units
set template_slug = slug
where template_slug is null and slug is not null;

-- Upgrade apply_wind_shift: prioritize suspending IGNITION permits in clashes & enforce strict owner_id check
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
  v_uid text := (select auth.uid());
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

  if v_is_public or v_owner is null or v_owner <> v_uid then
    if current_user not in ('amplify_admin', 'service_role', 'postgres') then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  end if;

  select coalesce(
    array_agg(distinct
      case
        when pa.hazard_type = 'IGNITION' then c.permit_a_id
        when pb.hazard_type = 'IGNITION' then c.permit_b_id
        else c.permit_a_id
      end
    ),
    array[]::uuid[]
  ) into v_suspended
  from public.simulate_unit_clashes(p_unit_id, p_new_wind_deg, null, null, null, null) c
  join public.permits pa on pa.id = c.permit_a_id
  join public.permits pb on pb.id = c.permit_b_id;

  if array_length(v_suspended, 1) > 0 then
    update public.permits set status = 'AUTO_SUSPENDED' where id = any(v_suspended);
  end if;

  update public.units set wind_deg = p_new_wind_deg where id = p_unit_id;

  update public.permits
  set updated_tokens_at = now()
  where unit_id = p_unit_id and status = 'ACTIVE' and plume_length_m > 0;

  v_hash := private.append_audit_event(
    p_unit_id,
    'WIND_SHIFT_CASCADE',
    jsonb_build_object(
      'wind_deg', p_new_wind_deg,
      'suspended_count', coalesce(array_length(v_suspended, 1), 0),
      'suspended_ids', v_suspended
    ),
    coalesce(v_uid, current_user)
  );

  return query select v_suspended, v_hash;
end;
$$;

-- Clone a public CSB preset (or user's own unit) into the authenticated user's RLS workspace
create or replace function public.clone_unit_to_workspace(
  p_source_unit_id uuid,
  p_name text default null
) returns public.units
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_src public.units;
  v_new public.units;
  v_label text;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_src
  from public.units
  where id = p_source_unit_id
    and (is_public = true or owner_id = v_uid);

  if not found then
    raise exception 'Source unit not found' using errcode = 'P0002';
  end if;

  v_label := nullif(trim(coalesce(p_name, '')), '');
  if v_label is null then
    v_label := v_src.name || ' (Workspace)';
  end if;

  insert into public.units (
    slug, template_slug, name, subtitle, csb_citation,
    width_m, depth_m, deck_heights_m,
    wind_deg, forecast_wind_deg, wind_speed_kt,
    is_public, is_ephemeral, owner_id
  ) values (
    null,
    coalesce(v_src.template_slug, v_src.slug),
    left(v_label, 80),
    v_src.subtitle,
    v_src.csb_citation,
    v_src.width_m, v_src.depth_m, v_src.deck_heights_m,
    v_src.wind_deg, v_src.forecast_wind_deg, v_src.wind_speed_kt,
    false, false, v_uid
  ) returning * into v_new;

  insert into public.permits (
    unit_id, ptw_code, title, contractor, hazard_type, deck_index,
    x_m, y_m, radius_m, z_bottom_m, z_top_m, fire_blanket_z_m,
    plume_length_m, plume_half_w0_m, plume_half_w1_m,
    work_window, status, owner_id
  )
  select
    v_new.id, ptw_code, title, contractor, hazard_type, deck_index,
    x_m, y_m, radius_m, z_bottom_m, z_top_m, fire_blanket_z_m,
    plume_length_m, plume_half_w0_m, plume_half_w1_m,
    work_window, 'ACTIVE', v_uid
  from public.permits
  where unit_id = v_src.id;

  get diagnostics v_count = row_count;

  perform private.append_audit_event(
    v_new.id,
    'WORKSPACE_CLONED',
    jsonb_build_object(
      'source_unit_id', v_src.id,
      'source_name', v_src.name,
      'permits_copied', v_count
    ),
    v_uid
  );

  select * into v_new from public.units where id = v_new.id;
  return v_new;
end;
$$;

-- Append a tamper-evident audit event for authenticated workspace actions
create or replace function public.log_permit_action(
  p_unit_id uuid,
  p_event_type text,
  p_payload jsonb default '{}'::jsonb
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_owner text;
  v_is_public boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select owner_id, is_public into v_owner, v_is_public
  from public.units
  where id = p_unit_id;

  if not found or v_is_public or v_owner <> v_uid then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return private.append_audit_event(
    p_unit_id,
    left(p_event_type, 48),
    coalesce(p_payload, '{}'::jsonb),
    v_uid
  );
end;
$$;

revoke execute on function public.clone_unit_to_workspace(uuid, text) from public;
revoke execute on function public.log_permit_action(uuid, text, jsonb) from public;
grant execute on function public.clone_unit_to_workspace(uuid, text) to authenticated;
grant execute on function public.log_permit_action(uuid, text, jsonb) to authenticated;
