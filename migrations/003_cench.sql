-- Blue Cench 4: golden tick, Cench numbers, sign-up details, Pro, styles for stories and notes, songs.
alter table users add column gold boolean not null default false, add column num text, add column born date, add column source text not null default '', add column pro_until bigint not null default 0, add column boost_until bigint not null default 0;
with n as (select id, row_number() over (order by created_at, id) rn from users) update users set num = (200000000 + (n.rn * 736338717) % 800000000)::text from n where n.id = users.id;
alter table users alter column num set not null, add constraint users_num_key unique (num);
update users set gold = true, verified = true where role = 'founder';
create index users_boost on users (boost_until) where boost_until > 0;
alter table stories add column style jsonb not null default '{}';
alter table notes add column style jsonb not null default '{}';
alter table posts add column song jsonb, add column style jsonb not null default '{}';
create table pro_requests (
  id text primary key, user_id text not null references users on delete cascade, months int not null, amount numeric(12,2) not null, currency text not null,
  note text not null default '', status text not null default 'waiting' check (status in ('waiting','paid','declined')), at bigint not null, done_at bigint not null default 0
);
create index pro_requests_at on pro_requests (status, at desc);
