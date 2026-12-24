-- Blue Cench 4.4: Cench Pro with its own styles, a free trial, gifts for friends and more links.
alter table users add column links jsonb not null default '[]', add column pro_trial bigint not null default 0;
alter table pro_requests add column for_id text references users on delete cascade;
