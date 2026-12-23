-- Blue Cench 4.1: decorations, message timers, messages for later, saved messages.
alter table users add column deco jsonb not null default '{}';
alter table convs add column timer int not null default 0;
alter table messages add column expires bigint not null default 0;
create index messages_expires on messages (expires) where expires > 0;
create table laters (
  id text primary key, user_id text not null references users on delete cascade, conv_id text not null references convs on delete cascade,
  kind text not null check (kind in ('send','remind')), text text not null default '', msg_id bigint, at bigint not null, made bigint not null
);
create index laters_at on laters (at);
create index laters_user on laters (user_id, at);
create table starred (user_id text not null references users on delete cascade, msg_id bigint not null references messages on delete cascade, at bigint not null, primary key (user_id, msg_id));
