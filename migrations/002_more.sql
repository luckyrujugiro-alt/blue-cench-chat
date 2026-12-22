alter table users add column cover text, add column kind text not null default 'person' check (kind in ('person','business')), add column biz jsonb not null default '{}';
alter table members add column archived boolean not null default false;
alter table convs add column public boolean not null default false;
create index convs_public on convs using gin (to_tsvector('simple', title)) where public;
alter table posts add column audience text not null default 'all' check (audience in ('all','followers')), add column views int not null default 0, add column shares int not null default 0, add column product text;
create index posts_words on posts using gin (to_tsvector('simple', caption));
alter table notes add column audience text not null default 'followers' check (audience in ('followers','mutual'));

create table post_views (post_id text not null references posts on delete cascade, user_id text not null references users on delete cascade, at bigint not null, primary key (post_id, user_id));
create index post_views_at on post_views (post_id, at);
create table visits (owner text not null references users on delete cascade, visitor text not null references users on delete cascade, day int not null, primary key (owner, day, visitor));
create table story_reacts (story_id text not null references stories on delete cascade, user_id text not null references users on delete cascade, emoji text not null, at bigint not null, primary key (story_id, user_id));

create table products (
  id text primary key, owner text not null references users on delete cascade,
  title text not null, about text not null default '', price text not null default '', link text not null default '',
  media jsonb not null, at bigint not null, active boolean not null default true
);
create index products_owner on products (owner, at desc);
create index products_words on products using gin (to_tsvector('simple', title || ' ' || about));
create table ads (
  id text primary key, owner text not null references users on delete cascade, product text not null references products on delete cascade,
  status text not null default 'pending' check (status in ('pending','active','rejected','ended')),
  days int not null, at bigint not null, ends bigint not null default 0, note text not null default ''
);
create index ads_live on ads (status, ends);
create table ad_events (ad_id text not null references ads on delete cascade, user_id text not null references users on delete cascade, kind text not null, day int not null, primary key (ad_id, kind, day, user_id));

create table awards (user_id text not null references users on delete cascade, key text not null, at bigint not null, claim text, primary key (user_id, key));
create table announcements (id text primary key, title text not null, body text not null, at bigint not null, until bigint not null, by_id text references users on delete set null);
