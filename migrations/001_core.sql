-- Blue Cench core schema. Times are milliseconds since 1970 (bigint).
create extension if not exists pg_trgm;

create table users (
  id text primary key,
  username text not null unique check (username = lower(username)),
  name text not null,
  email text unique,
  email_ok boolean not null default false,
  bio text not null default '',
  website text not null default '',
  avatar text,
  private boolean not null default false,
  verified boolean not null default false,
  role text not null default 'user' check (role in ('user','moderator','founder')),
  banned boolean not null default false,
  pass text not null,
  recovery jsonb not null default '[]',
  prefs jsonb not null default '{}',
  created_at bigint not null,
  last_seen bigint not null default 0,
  online_until bigint not null default 0,
  followers int not null default 0,
  following int not null default 0
);
create index users_name_trgm on users using gin ((username || ' ' || lower(name)) gin_trgm_ops);
create index users_words on users using gin (to_tsvector('simple', username || ' ' || name));
create index users_prefix on users (username text_pattern_ops);
create index users_created on users (created_at desc);
create index users_popular on users (followers desc, id);

create table sessions (
  id text primary key,
  user_id text not null references users on delete cascade,
  at bigint not null, last_at bigint not null,
  ua text not null default '', ip text not null default ''
);
create index sessions_user on sessions (user_id);

create table tokens (
  id text primary key, user_id text not null references users on delete cascade,
  kind text not null, expires bigint not null
);

create table follows (
  a text not null references users on delete cascade,
  b text not null references users on delete cascade,
  status text not null check (status in ('ok','pending')),
  at bigint not null,
  primary key (a, b)
);
create index follows_b on follows (b, status, at desc);

create table blocks (
  a text not null references users on delete cascade,
  b text not null references users on delete cascade,
  at bigint not null,
  primary key (a, b)
);
create index blocks_b on blocks (b);

create table recent_searches (
  user_id text not null references users on delete cascade,
  q text not null, target text, at bigint not null,
  primary key (user_id, q)
);

-- scope says who may download a file: me | public | acct (whoever may see the owner) | c:<conversation id>
create table media (
  id text primary key,
  owner text not null references users on delete cascade,
  key text not null, mime text not null, name text not null default '',
  size bigint not null, w int not null default 0, h int not null default 0, dur real not null default 0,
  scope text not null default 'me', at bigint not null
);
create index media_owner on media (owner);
create index media_key on media (key);

create table posts (
  id text primary key,
  user_id text not null references users on delete cascade,
  caption text not null default '', media jsonb not null, tags text[] not null default '{}',
  location text not null default '', at bigint not null, edited bigint not null default 0,
  comments_off boolean not null default false,
  like_count int not null default 0, comment_count int not null default 0
);
create index posts_user on posts (user_id, at desc);
create index posts_at on posts (at desc);
create index posts_tagged on posts (at desc) where tags <> '{}';
create index posts_tags on posts using gin (tags);

create table comments (
  id text primary key,
  post_id text not null references posts on delete cascade,
  user_id text not null references users on delete cascade,
  parent text references comments on delete cascade,
  text text not null, at bigint not null, like_count int not null default 0
);
create index comments_post on comments (post_id, at);
create index comments_parent on comments (parent, at);
create index comments_user on comments (user_id);

create table post_likes (
  post_id text not null references posts on delete cascade,
  user_id text not null references users on delete cascade,
  at bigint not null, primary key (post_id, user_id)
);
create index post_likes_user on post_likes (user_id);
create table comment_likes (
  comment_id text not null references comments on delete cascade,
  user_id text not null references users on delete cascade,
  at bigint not null, primary key (comment_id, user_id)
);
create index comment_likes_user on comment_likes (user_id);
create table saves (
  user_id text not null references users on delete cascade,
  post_id text not null references posts on delete cascade,
  at bigint not null, primary key (user_id, post_id)
);
create index saves_post on saves (post_id);

create table stories (
  id text primary key,
  user_id text not null references users on delete cascade,
  media jsonb, text text not null default '', bg text,
  at bigint not null, expires bigint not null
);
create index stories_user on stories (user_id, at);
create table story_views (
  story_id text not null references stories on delete cascade,
  user_id text not null references users on delete cascade,
  at bigint not null, primary key (story_id, user_id)
);
create table highlights (
  id text primary key,
  user_id text not null references users on delete cascade,
  title text not null, story_ids text[] not null, at bigint not null
);
create index highlights_user on highlights (user_id, at);
create table notes (
  user_id text primary key references users on delete cascade,
  text text not null, at bigint not null, expires bigint not null
);

create table convs (
  id text primary key,
  kind text not null check (kind in ('dm','group')),
  dm_key text unique,
  title text not null default '', about text not null default '', photo text,
  perms jsonb not null default '{}',
  invite text unique,
  created_by text references users on delete set null,
  at bigint not null, last_at bigint not null, last_id bigint not null default 0
);
create table members (
  conv_id text not null references convs on delete cascade,
  user_id text not null references users on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','moderator','member')),
  at bigint not null,
  last_read bigint not null default 0, last_delivered bigint not null default 0,
  cleared bigint not null default 0,         -- messages up to this id are hidden for this person
  muted_until bigint not null default 0,
  pinned boolean not null default false, hidden boolean not null default false,
  look jsonb not null default '{}',
  primary key (conv_id, user_id)
);
create index members_user on members (user_id);

create table messages (
  id bigint generated always as identity primary key,
  conv_id text not null references convs on delete cascade,
  from_id text references users on delete set null,
  kind text not null,
  text text not null default '', data jsonb not null default '{}',
  reply_to bigint,
  at bigint not null, edited bigint not null default 0, deleted boolean not null default false,
  client_id text,
  unique (from_id, client_id)
);
create index messages_conv on messages (conv_id, id desc);
create index messages_text on messages using gin (lower(text) gin_trgm_ops);
create table hidden_messages (
  user_id text not null references users on delete cascade,
  msg_id bigint not null references messages on delete cascade,
  primary key (user_id, msg_id)
);
create table reactions (
  msg_id bigint not null references messages on delete cascade,
  user_id text not null references users on delete cascade,
  emoji text not null, at bigint not null,
  primary key (msg_id, user_id)
);
create table pins (
  conv_id text not null references convs on delete cascade,
  msg_id bigint not null references messages on delete cascade,
  by_id text, at bigint not null,
  primary key (conv_id, msg_id)
);

create table calls (
  id text primary key,
  conv_id text not null references convs on delete cascade,
  kind text not null check (kind in ('audio','video')),
  by_id text references users on delete set null,
  at bigint not null, answered_at bigint not null default 0, ended_at bigint not null default 0,
  status text not null default 'ringing'      -- ringing | active | ended | missed | declined | busy | cancelled
);
create index calls_conv on calls (conv_id, at desc);
create index calls_live on calls (at) where ended_at = 0;
create table call_parties (
  call_id text not null references calls on delete cascade,
  user_id text not null references users on delete cascade,
  state text not null,                        -- ringing | joined | left | declined | busy | missed
  peer text not null default '', mic boolean not null default true, cam boolean not null default false,
  at bigint not null, ping bigint not null default 0,
  primary key (call_id, user_id)
);
create index call_parties_user on call_parties (user_id, at desc);

create table notifs (
  id text primary key,
  user_id text not null references users on delete cascade,
  from_id text references users on delete cascade,
  type text not null, post_id text references posts on delete cascade,
  comment_id text references comments on delete cascade,
  text text not null default '', link text not null default '',
  at bigint not null, read boolean not null default false
);
create index notifs_user on notifs (user_id, at desc);

create table push_subs (
  endpoint text primary key,
  user_id text not null references users on delete cascade,
  sub jsonb not null, at bigint not null
);
create index push_user on push_subs (user_id);

create table reports (
  id text primary key, by_id text references users on delete set null,
  kind text not null, target text not null, reason text not null, preview text not null default '',
  at bigint not null, open boolean not null default true
);
create index reports_open on reports (open, at desc);
create table audit (
  id bigint generated always as identity primary key,
  by_id text, by_name text not null default '', action text not null,
  target text not null default '', detail text not null default '', at bigint not null
);
create table settings (k text primary key, v jsonb not null);
