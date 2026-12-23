begin;
create table if not exists people (
 id int primary key, name text not null, avatar text not null,
 city text not null, bio text not null, cover text not null
);
create table if not exists friends (
 sender int references people, recipient int references people, accepted boolean not null default false,
 created timestamptz not null default now(), check(sender<>recipient),primary key(sender,recipient)
);
create unique index if not exists one_pair on friends(least(sender,recipient),greatest(sender,recipient));
create table if not exists clubs (
 id serial primary key,name text not null, photo text not null, about text not null, owner_id int references people
);
create table if not exists members (
 club int references clubs, who int references people, primary key(club,who)
);
create table if not exists posts (
 id serial primary key, author int not null references people, club int references clubs, body text not null, photo text,
 created timestamptz not null default now(), original int references posts on delete set null
);
create index if not exists posts_by_author on posts(author,id desc);
create index if not exists posts_by_group on posts(club,id desc);
create table if not exists reactions (
 who int references people,post int references posts on delete cascade, kind text check(kind in ('like','save')),
 created timestamptz not null default now(), primary key(post,who,kind)
);
create index if not exists saved_by on reactions(who,kind,created desc);
create table if not exists replies (
 id serial primary key,post int references posts on delete cascade, author int references people,
 body text not null,created timestamptz not null default now()
);
create index if not exists post_replies on replies(post,id);
create table if not exists letters (
 id serial primary key,sender int references people,recipient int references people,body text not null,
 created timestamptz not null default now(),seen boolean not null default false,check(sender<>recipient)
);
create index if not exists conversation on letters(least(sender,recipient),greatest(sender,recipient),id desc);
create table if not exists outings (
 id serial primary key,title text not null,place text not null,starts timestamptz not null,photo text not null,host int references people
);
create table if not exists guests (
 outing int references outings, who int references people, primary key(outing,who)
);
create table if not exists seen (who int primary key references people, since timestamptz not null);
create table if not exists favorites(who int references people,track int,primary key(who,track));
create table if not exists uploads (
 name text primary key,owner_id int not null references people,mime text not null,
 content bytea not null,created timestamptz not null default now()
);
create index if not exists posts_by_original on posts(original) where original is not null;
-- Fixture data is installed once. Restarting keeps edits and deletions.
do $seed$
begin
if exists (select from people) then return; end if;
insert into people values
 (1,'Alex Reed','alex','Portland','Designer and weekend cyclist. Usually carrying a camera.','forest'),
 (2,'Mira Lane','mira','Seattle','Climbing mountains and documenting the quiet in between.','lake'),
 (3,'Sam Rivera','sam','San Francisco','Recording little sounds from big cities.','sound'),
 (4,'Ivy Harris','ivy','London','I make spaces for people to read, work and rest.','studio'),
 (5,'Finn Larsen','finn','Oslo','Film photographer. Learning to surf.','surf'),
 (6,'Maya Bell','maya','Chicago','Illustrator and collector of old books.','books'),
 (7,'Noah Walker','noah','Portland','Bikes and bookstores. Ask me about the river loop.','bike'),
 (8,'Ada Moore','ada','Toronto','Making a small magazine about wild places.','wild'),
 (9,'Jules Cruz','jules','Lisbon','Here for good coffee and long bike rides.','coffee'),
 (10,'Dan Park','dan','New York','I shoot street photos after work.','street'),
 (11,'Rosa Diaz','rosa','Madrid','Architect. Most likely out walking.','city'),
 (12,'Mia Rossi','mia','Florence','Outdoor guide. I love a good sunrise.','sunrise');
insert into friends(sender,recipient,accepted) values
 (1,2,true),(3,1,true),(4,1,true),(1,5,true),(6,1,true),(1,7,true),(8,1,false),(2,5,true),(3,6,true),(4,8,true),(8,10,true),(9,2,true),(11,12,true);
insert into clubs(name,photo,about,owner_id) values
 ('Outdoors Club','wild','Trail notes, weekend escapes and good company.',2),
 ('Analog Society','film','Film scans, darkroom tips and camera walks.',5),
 ('Studio Radio','sound','Share records and discover independent artists.',3),
 ('Design Circle','studio','A place to exchange ideas and get feedback.',4),
 ('Coffee Culture','coffee','From single origins to neighborhood cafés.',9),
 ('City Cyclists','bike','Meet at the bridge every Saturday morning.',7),
 ('Book Exchange','books','Trade a favorite book for a new one.',6),
 ('Night Sky','stars','Watch parties and astrophotography.',8);
insert into members select id,owner_id from clubs;
insert into members select c.id,p.id from clubs c cross join people p
 where (p.id=1 and c.id<=3) or (p.id<>1 and (p.id+c.id)%3=0) on conflict do nothing;
insert into outings(title,place,starts,photo,host) values
 ('Golden hour photo walk','Eastbank Esplanade',current_date+interval '3 days 17 hours','city',5),
 ('Coffee by the river','Waterfront Park',current_date+interval '6 days 10 hours','coffee',9),
 ('Forest Park trail day','Lower Macleay',current_date+interval '9 days 8 hours','hike',2),
 ('Open studio night','Warehouse 12',current_date+interval '14 days 19 hours','sound',3);
insert into guests select id,host from outings;
insert into guests values (1,3),(1,6),(1,8),(2,1),(3,9),(3,10);
insert into posts(author,body,photo,created)
 select 1+((i*5)%12),
 (array['A frame from the weekend.','The long way home.','From the archives.','I would come back here in a heartbeat.','Next stop on our road trip.','A small moment worth keeping.','Sunday, on film.'])[1+i%7] || ' Roll ' || (1+i/24) || ', frame ' || (1+i%24) || '.',
 (array['city','sunset','stars','surf','bike','wild','cabin','sand','studio','hike','art','alps','coast','peaks','forest','coffee','books'])[1+i%17],
 now()-(i+10)*interval '3 hours' from generate_series(1199,0,-1)i;
insert into posts(author,club,body,photo,created)
 select owner_id,id,about,photo,now()-(id+7)*interval '2 hours' from clubs;
insert into posts(author,club,body,photo,created) values
 (1,null,'Anyone up for a ride along the river on Saturday? Meet by the old bridge at 9.','bike',now()-interval '10 hours'),
 (6,null,'My sketchbook got a little more colorful this week.','art',now()-interval '7 hours'),
 (4,4,'The new studio is finally open! Come by for coffee and a look around.','studio',now()-interval '4 hours'),
 (3,null,'Pulled the old amp out of storage and spent the whole afternoon recording. Anyone have a favorite mic for acoustic guitar?','sound',now()-interval '2 hours'),
 (2,null,'First light at Lago di Braies. We had the whole lake to ourselves for a few minutes before the boats went out.','lake',now()-interval '18 minutes');
insert into reactions(who,post,kind,created)
 select who,posts.id,'like',posts.created+interval '2 minutes' from posts cross join generate_series(2,12) who
 where posts.author<>who and (who+posts.id)%4<>0 and posts.id>1180;
insert into reactions(who,post,kind) values(1,1212,'save'),(1,1210,'save'),(1,1209,'save');
insert into replies(post,author,body,created) values
 (1213,5,'That reflection! What time did you get there?',now()-interval '12 minutes'),
 (1213,2,'Just before seven. It was still really cold.',now()-interval '8 minutes'),
 (1213,8,'Adding this to our itinerary.',now()-interval '4 minutes'),
 (1212,4,'I have a spare condenser if you want to try it.',now()-interval '1 hour'),
 (1211,1,'Love those windows!',now()-interval '3 hours');
insert into letters(sender,recipient,body,created,seen) values
 (1,2,'How was the walk?',now()-interval '4 hours',true),
 (2,1,'So good! The clouds lifted right as we got to the lake.',now()-interval '2 hours',true),
 (1,2,'You got the pictures back already?',now()-interval '30 minutes',true),
 (2,1,'Just shared the first one!',now()-interval '14 minutes',false),
 (3,1,'Studio session tomorrow?',now()-interval '1 hour',false),
 (7,1,'Count me in for Saturday.',now()-interval '2 hours',true),
 (4,1,'I left your prints on the table.',now()-interval '1 day',true),
 (6,1,'I found that book you wanted.',now()-interval '2 days',true);
end $seed$;
commit;
