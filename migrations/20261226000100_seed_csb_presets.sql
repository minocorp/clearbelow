-- Seed Hazard Rules & 3 U.S. CSB-Modeled Public Turnaround Scenarios
-- Note: Each unit stores the safe morning approval wind (wind_deg) so all initial ACTIVE permits
-- pass PostgreSQL 17 4D EXCLUDE constraints cleanly, while forecast_wind_deg represents the
-- afternoon wind-shift front that exposes vertical + downwind SIMOPS collisions.

insert into public.hazard_rules (id, hazard_a, hazard_b, is_symmetric, severity, csb_reference, description) values
  ('IGNITION_X_FLAMMABLE', 'IGNITION', 'FLAMMABLE_OPEN', false, 'CRITICAL', 'U.S. CSB Evergreen Packaging (2020)', 'Vertical hot-work spark drop intersects downwind flammable vapor plume'),
  ('CRANE_X_CRANE',        'CRANE_LIFT', 'CRANE_LIFT', true,  'CRITICAL', 'SIMOPS Overhead Drop Zone', 'Overlapping crane boom swing and suspended load drop envelopes'),
  ('CRANE_X_FLAMMABLE',    'CRANE_LIFT', 'FLAMMABLE_OPEN', false, 'HIGH', 'U.S. CSB Wacker Polysilicon (2020)', 'Suspended heavy load drop over pressurized flange line-break'),
  ('RADIOGRAPHY_X_RADIO',  'RADIOGRAPHY', 'RADIOGRAPHY', true, 'HIGH', 'Radiation Exclusion Overlap', 'Overlapping industrial gamma radiography exclusion perimeters'),
  ('CONFINED_X_IGNITION',  'CONFINED_SPACE', 'IGNITION', false, 'CRITICAL', 'U.S. CSB Evergreen Packaging (2020)', 'Unshielded hot-work above confined space vessel entry or vent')
on conflict (id) do nothing;

do $$
declare
  u_alk uuid := '11111111-1111-4111-8111-111111111101';
  u_wck uuid := '11111111-1111-4111-8111-111111111102';
  u_pap uuid := '11111111-1111-4111-8111-111111111103';
begin
  -- Scenario 1: Alkylation Unit — Hot-Work Spark Drop x Flange Break
  insert into public.units (
    id, slug, name, subtitle, csb_citation,
    width_m, depth_m, deck_heights_m, wind_deg, forecast_wind_deg, wind_speed_kt, is_public
  ) values (
    u_alk,
    'alkylation-hot-work',
    'Alkylation Unit 4',
    'Overhead arc welding above Deck 1 light hydrocarbon flange break',
    'Modeled on U.S. CSB SIMOPS hot-work & line-break investigations',
    40.0, 40.0, array[0.0, 4.7, 9.4, 14.1], 135.0, 315.0, 12.0, true
  ) on conflict (id) do nothing;

  insert into public.permits (
    unit_id, ptw_code, title, contractor, hazard_type, deck_index,
    x_m, y_m, radius_m, z_bottom_m, z_top_m, plume_length_m, plume_half_w0_m, plume_half_w1_m,
    work_window, status
  ) values
    (u_alk, 'PTW-2041', 'Overhead Pipe Rack Arc Welding', 'Apex Mechanical', 'IGNITION', 3,
      22.0, 18.0, 3.0, 0.0, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 13:00+00, 2027-01-10 16:00+00)', 'ACTIVE'),
    (u_alk, 'PTW-2042', 'Light HC / Acid Flange Opening', 'Vanguard Piping', 'FLAMMABLE_OPEN', 1,
      14.0, 26.0, 2.0, 0.0, 5.5, 16.0, 1.2, 4.2, '[2027-01-10 12:30+00, 2027-01-10 15:30+00)', 'ACTIVE'),
    (u_alk, 'PTW-2043', 'Exchanger Bundle Crane Lift', 'Titan Rigging', 'CRANE_LIFT', 2,
      33.0, 10.0, 4.2, 0.0, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 08:00+00, 2027-01-10 11:30+00)', 'ACTIVE'),
    (u_alk, 'PTW-2044', 'Cold Relief Valve Inspection', 'Plant Operations', 'COLD_WORK', 0,
      9.0, 30.0, 2.5, 0.0, 4.7, 0.0, 1.2, 1.2, '[2027-01-10 09:00+00, 2027-01-10 17:00+00)', 'ACTIVE'),
    (u_alk, 'PTW-2045', 'East Column Scaffold Erection', 'Kestrel Access', 'SCAFFOLD', 2,
      32.0, 28.0, 2.8, 4.7, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 07:00+00, 2027-01-10 12:00+00)', 'ACTIVE'),
    (u_alk, 'PTW-2046', 'Relief Line Gamma Radiography', 'NDT Global', 'RADIOGRAPHY', 0,
      27.0, 31.0, 4.5, 0.0, 4.7, 0.0, 1.2, 1.2, '[2027-01-10 16:00+00, 2027-01-10 18:00+00)', 'ACTIVE');

  -- Scenario 2: Polysilicon 5F — Wacker HCl Release Pattern
  insert into public.units (
    id, slug, name, subtitle, csb_citation,
    width_m, depth_m, deck_heights_m, wind_deg, forecast_wind_deg, wind_speed_kt, is_public
  ) values (
    u_wck,
    'polysilicon-hcl-flange',
    'Polysilicon Access Structure',
    'Multi-crew turnaround platform with anhydrous HCl flange release & egress hazard',
    'U.S. CSB Wacker Polysilicon Investigation (Charleston, TN, Nov 2020)',
    40.0, 40.0, array[0.0, 4.7, 9.4, 14.1], 65.0, 245.0, 15.0, true
  ) on conflict (id) do nothing;

  insert into public.permits (
    unit_id, ptw_code, title, contractor, hazard_type, deck_index,
    x_m, y_m, radius_m, z_bottom_m, z_top_m, plume_length_m, plume_half_w0_m, plume_half_w1_m,
    work_window, status
  ) values
    (u_wck, 'PTW-5011', 'Graphite Exchanger Hot Torquing', 'Delta Millwrights', 'IGNITION', 3,
      25.0, 22.0, 3.0, 0.0, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 11:00+00, 2027-01-10 15:00+00)', 'ACTIVE'),
    (u_wck, 'PTW-5012', 'Anhydrous HCl Discharge Flange', 'Chemline Crew B', 'FLAMMABLE_OPEN', 1,
      12.0, 16.0, 2.2, 0.0, 5.5, 17.0, 1.4, 4.4, '[2027-01-10 10:30+00, 2027-01-10 14:30+00)', 'ACTIVE'),
    (u_wck, 'PTW-5013', 'Upper Platform Rigging Hoist', 'Ridgeway Rigging', 'CRANE_LIFT', 2,
      19.0, 20.0, 3.5, 0.0, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 15:00+00, 2027-01-10 17:30+00)', 'ACTIVE'),
    (u_wck, 'PTW-5014', 'Neutralizer Wash Standby', 'Plant HSE', 'COLD_WORK', 0,
      9.0, 12.0, 2.5, 0.0, 4.7, 0.0, 1.2, 1.2, '[2027-01-10 07:00+00, 2027-01-10 17:00+00)', 'ACTIVE');

  -- Scenario 3: Paper Mill — Evergreen Packaging Confined Resin Fire Pattern
  insert into public.units (
    id, slug, name, subtitle, csb_citation,
    width_m, depth_m, deck_heights_m, wind_deg, forecast_wind_deg, wind_speed_kt, is_public
  ) values (
    u_pap,
    'paper-mill-confined-resin',
    'Downflow Bleaching Tower',
    'Duct hot-work above confined-space flammable resin vessel relining',
    'U.S. CSB Evergreen Packaging Paper Mill Investigation (Canton, NC, Sep 2020)',
    40.0, 40.0, array[0.0, 4.7, 9.4, 14.1], 315.0, 135.0, 9.0, true
  ) on conflict (id) do nothing;

  insert into public.permits (
    unit_id, ptw_code, title, contractor, hazard_type, deck_index,
    x_m, y_m, radius_m, z_bottom_m, z_top_m, plume_length_m, plume_half_w0_m, plume_half_w1_m,
    work_window, status
  ) values
    (u_pap, 'PTW-8801', 'Upper Ductwork Hot-Work & Grinding', 'FiberTech Welding', 'IGNITION', 3,
      16.0, 24.0, 3.0, 0.0, 14.1, 0.0, 1.2, 1.2, '[2027-01-10 13:00+00, 2027-01-10 16:30+00)', 'ACTIVE'),
    (u_pap, 'PTW-8802', 'Vessel Relining — Flammable Resin', 'Coatings Corp', 'FLAMMABLE_OPEN', 1,
      24.0, 16.0, 2.2, 0.0, 5.5, 15.0, 1.2, 4.0, '[2027-01-10 12:00+00, 2027-01-10 16:00+00)', 'ACTIVE'),
    (u_pap, 'PTW-8803', 'Exhaust Blower Mechanical Check', 'Mill Maintenance', 'COLD_WORK', 2,
      10.0, 12.0, 2.5, 4.7, 9.4, 0.0, 1.2, 1.2, '[2027-01-10 08:00+00, 2027-01-10 11:30+00)', 'ACTIVE'),
    (u_pap, 'PTW-8804', 'Lower Manway Confined Space Entry', 'Vessel Rescue Team', 'CONFINED_SPACE', 0,
      24.0, 16.0, 2.8, 0.0, 4.7, 0.0, 1.2, 1.2, '[2027-01-10 08:00+00, 2027-01-10 11:30+00)', 'ACTIVE');

  -- Record initial tamper-evident genesis audit hashes
  perform private.append_audit_event(u_alk, 'SHIFT_PRESET_SEEDED', '{"scenario":"alkylation-hot-work","permits":6}'::jsonb, 'system');
  perform private.append_audit_event(u_wck, 'SHIFT_PRESET_SEEDED', '{"scenario":"polysilicon-hcl-flange","permits":4}'::jsonb, 'system');
  perform private.append_audit_event(u_pap, 'SHIFT_PRESET_SEEDED', '{"scenario":"paper-mill-confined-resin","permits":4}'::jsonb, 'system');
end;
$$;
