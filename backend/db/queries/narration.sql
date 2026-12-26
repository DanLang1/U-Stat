-- name: NarrationUsageToday :one
select
  coalesce(sum(recordings), 0)::bigint as total,
  coalesce(sum(recordings) filter (where device_id = $1), 0)::bigint as device
from narration_usage
where day = (now() at time zone 'utc')::date;

-- name: CountNarration :exec
insert into narration_usage (device_id, recordings)
values ($1, 1)
on conflict (day, device_id) do update
set recordings = narration_usage.recordings + 1;
