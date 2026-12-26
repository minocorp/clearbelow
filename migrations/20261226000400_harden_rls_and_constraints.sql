-- Hardening Migration:
-- 1. Prevent authenticated users from directly UPDATE-ing public.units (blocks chain_head forgery,
--    wind_deg desync outside apply_wind_shift, and is_ephemeral mutations).
-- 2. Enforce permits.fire_blanket_z_m bounds so fire_blanket_z_m = z_top_m cannot create an empty
--    numrange that silently bypasses 4D GiST exclusion constraints.
-- 3. Preserve permit status when cloning a workspace (avoids 23P01 crash when cloning a unit with
--    AUTO_SUSPENDED permits at a dangerous committed wind).

drop policy if exists "units_update_own" on public.units;
revoke update on public.units from authenticated;

alter table public.permits
  drop constraint if exists permits_blanket_valid,
  add constraint permits_blanket_valid check (
    fire_blanket_z_m is null
    or (fire_blanket_z_m >= z_bottom_m and fire_blanket_z_m < z_top_m)
  );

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
    work_window, status, v_uid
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
