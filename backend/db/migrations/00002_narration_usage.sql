-- +goose Up
create table narration_usage (
  day date not null default (now() at time zone 'utc')::date,
  device_id text not null,
  recordings integer not null,
  primary key (day, device_id)
);

alter table narration_usage enable row level security;

-- +goose StatementBegin
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ustat_api') then
    grant select, insert, update on narration_usage to ustat_api;
  end if;
end
$$;
-- +goose StatementEnd

-- +goose Down
drop table narration_usage;
