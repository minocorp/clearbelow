-- Grant execute on pure IMMUTABLE math helpers called by SECURITY INVOKER RPCs
grant execute on function public.build_hazard_boxes(
  double precision, double precision, double precision, double precision,
  double precision, double precision, double precision, int
) to anon, authenticated;

grant execute on function public.sat_box_intersects_plume(
  double precision, double precision, double precision,
  double precision, double precision, double precision,
  double precision, double precision, double precision
) to anon, authenticated;
