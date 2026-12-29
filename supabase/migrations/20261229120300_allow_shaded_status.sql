-- Scenes where mountain shadow hides the lake are recorded as shaded, not as cloudy.
alter table public.observations drop constraint observations_status_check;
alter table public.observations add constraint observations_status_check
  check (status in ('ok', 'cloudy', 'shaded', 'frozen', 'failed'));
