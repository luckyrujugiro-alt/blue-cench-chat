-- Blue Cench 4.3: photos and files can live in the database, for hosts whose disk is wiped (MEDIA_STORE=db).
create table media_data (key text not null, n int not null, at bigint not null, data bytea not null, primary key (key, n));
create index media_data_at on media_data (at);
