-- Blue Cench 4.2: problems seen by the server and by the app, for the founder dashboard.
create table problems (id text primary key, side text not null, message text not null, detail text not null default '', n int not null default 1, first bigint not null, last bigint not null);
create index problems_last on problems (last);
