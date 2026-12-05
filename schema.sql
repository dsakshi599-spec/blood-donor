-- Re-runnable: removes any earlier bd_ objects first (only bd_ ones). Deletes bd_ data, never other apps.
drop trigger if exists bd_on_signup on auth.users;
drop table if exists bd_contact_log,bd_admin_logs,bd_requests,bd_donors,bd_profiles cascade;
drop function if exists bd_new_user(),bd_req_guard(),bd_is_admin(),bd_search_donors(text,text,text),bd_active_requests(),bd_public_stats(),bd_reveal_donor_contact(uuid),bd_reveal_request_contact(uuid),bd_admin_set_donor(uuid,text),bd_admin_set_request(uuid,text) cascade;
-- Blood Donor Finder: run in Supabase SQL Editor. All objects prefixed bd_ so they
-- cannot collide with other apps sharing the same Supabase project.
create table bd_profiles(id uuid primary key references auth.users on delete cascade,
 full_name text not null check(length(trim(full_name)) between 2 and 80),
 phone text not null check(phone ~ '^[6-9][0-9]{9}$'),
 role text not null default 'seeker' check(role in('donor','seeker','admin')),
 created_at timestamptz not null default now());
create table bd_donors(user_id uuid primary key references bd_profiles(id) on delete cascade,
 blood_group text not null check(blood_group in('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 gender text not null check(gender in('male','female','other')),
 dob date not null, district text not null, area text not null,
 last_donation_date date, available boolean not null default true,
 contact_consent boolean not null default false,
 status text not null default 'pending' check(status in('pending','approved','rejected','blocked')),
 created_at timestamptz not null default now());
create index on bd_donors(blood_group,district) where status='approved';
create table bd_requests(id uuid primary key default gen_random_uuid(),
 requester uuid not null references bd_profiles(id) on delete cascade,
 patient_name text not null check(length(patient_name)<=80),
 blood_group text not null check(blood_group in('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 units int not null check(units between 1 and 10),
 hospital text not null check(length(hospital)<=100), district text not null,
 required_date date not null, contact_phone text not null check(contact_phone ~ '^[6-9][0-9]{9}$'),
 urgency text not null default 'urgent' check(urgency in('urgent','planned')),
 note text check(length(note)<=300),
 status text not null default 'pending' check(status in('pending','verified','rejected','fulfilled','cancelled')),
 created_at timestamptz not null default now());
create table bd_contact_log(id bigint generated always as identity primary key,actor uuid not null,target uuid not null,created_at timestamptz not null default now());
create table bd_admin_logs(id bigint generated always as identity primary key,admin uuid not null,action text not null,target uuid,created_at timestamptz not null default now());

-- signup trigger: acts ONLY for signups from this app (metadata app='bdf'); role can never be 'admin' here
create function bd_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare m jsonb:=new.raw_user_meta_data; r text;
begin
 if coalesce(m->>'app','')<>'bdf' then return new; end if;
 r:=case when m->>'role'='donor' then 'donor' else 'seeker' end;
 insert into bd_profiles(id,full_name,phone,role) values(new.id,trim(m->>'full_name'),m->>'phone',r);
 if r='donor' then
  if (m->>'dob')::date > current_date-interval '18 years' or (m->>'dob')::date < current_date-interval '65 years' then raise exception 'Donor age must be 18 to 65'; end if;
  if nullif(m->>'last_donation_date','')::date > current_date then raise exception 'Last donation date is in the future'; end if;
  insert into bd_donors(user_id,blood_group,gender,dob,district,area,last_donation_date,contact_consent)
  values(new.id,m->>'blood_group',m->>'gender',(m->>'dob')::date,coalesce(nullif(trim(m->>'district'),''),'Belagavi'),trim(m->>'area'),nullif(m->>'last_donation_date','')::date,coalesce((m->>'contact_consent')::boolean,false));
 end if; return new; end$$;
create trigger bd_on_signup after insert on auth.users for each row execute function bd_new_user();

create function bd_req_guard() returns trigger language plpgsql as $$
begin
 if new.required_date<current_date then raise exception 'Needed-by date is in the past'; end if;
 if (select count(*) from bd_requests where requester=new.requester and created_at>now()-interval '1 day')>=3 then raise exception 'Limit: 3 requests per day'; end if;
 return new; end$$;
create trigger bd_req_guard before insert on bd_requests for each row execute function bd_req_guard();

create function bd_is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from bd_profiles where id=auth.uid() and role='admin') $$;

-- RLS + least-privilege grants (Supabase grants everything by default; take it back first)
alter table bd_profiles enable row level security; alter table bd_donors enable row level security;
alter table bd_requests enable row level security; alter table bd_contact_log enable row level security; alter table bd_admin_logs enable row level security;
revoke all on bd_profiles,bd_donors,bd_requests,bd_contact_log,bd_admin_logs from anon,authenticated;
grant select on bd_profiles,bd_donors,bd_requests to authenticated;
grant update(full_name,phone) on bd_profiles to authenticated;
grant update(district,area,last_donation_date,available,contact_consent) on bd_donors to authenticated;
grant insert(requester,patient_name,blood_group,units,hospital,district,required_date,contact_phone,urgency,note) on bd_requests to authenticated;
grant update(status) on bd_requests to authenticated;
create policy p_sel on bd_profiles for select to authenticated using(id=auth.uid() or bd_is_admin());
create policy p_upd on bd_profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy d_sel on bd_donors for select to authenticated using(user_id=auth.uid() or bd_is_admin());
create policy d_upd on bd_donors for update to authenticated using(user_id=auth.uid() and status in('pending','approved')) with check(user_id=auth.uid());
create policy r_sel on bd_requests for select to authenticated using(requester=auth.uid() or bd_is_admin());
create policy r_ins on bd_requests for insert to authenticated with check(requester=auth.uid());
create policy r_upd on bd_requests for update to authenticated using(requester=auth.uid() and status in('pending','verified')) with check(requester=auth.uid() and status in('fulfilled','cancelled'));

-- public, privacy-safe reads (no phone, no full name, only approved + available + consenting + past the interval)
create function bd_search_donors(p_group text,p_district text default '',p_area text default '')
returns table(user_id uuid,display_name text,blood_group text,district text,area text,last_donation_date date)
language sql stable security definer set search_path=public as $$
 select d.user_id, split_part(p.full_name,' ',1)||coalesce(' '||left(nullif(split_part(p.full_name,' ',2),''),1)||'.',''),
  d.blood_group,d.district,d.area,d.last_donation_date
 from bd_donors d join bd_profiles p on p.id=d.user_id
 where d.status='approved' and d.available and d.contact_consent and d.blood_group=p_group
  and (coalesce(p_district,'')='' or d.district ilike p_district)
  and (coalesce(p_area,'')='' or d.area ilike '%'||replace(replace(p_area,'%',''),'_','')||'%')
  and (d.last_donation_date is null or d.last_donation_date+(case when d.gender='male' then 90 else 120 end)<=current_date)
 order by d.last_donation_date nulls first limit 50 $$;
create function bd_active_requests() returns table(id uuid,blood_group text,units int,hospital text,district text,required_date date,urgency text,note text)
language sql stable security definer set search_path=public as $$
 select id,blood_group,units,hospital,district,required_date,urgency,note from bd_requests
 where status='verified' and required_date>=current_date order by (urgency='urgent') desc,required_date limit 50 $$;
create function bd_public_stats() returns json language sql stable security definer set search_path=public as $$
 select json_build_object('donors',(select count(*) from bd_donors where status='approved'),
  'open',(select count(*) from bd_requests where status='verified' and required_date>=current_date),
  'fulfilled',(select count(*) from bd_requests where status='fulfilled')) $$;

-- phone reveal: login required, consent + approval enforced server-side, 10/hour cap, audit logged
create function bd_reveal_donor_contact(p_id uuid) returns text language plpgsql security definer set search_path=public as $$
declare ph text;
begin
 if auth.uid() is null then raise exception 'Log in first'; end if;
 if (select count(*) from bd_contact_log where actor=auth.uid() and created_at>now()-interval '1 hour')>=10 then raise exception 'Limit: 10 phone reveals per hour'; end if;
 select p.phone into ph from bd_donors d join bd_profiles p on p.id=d.user_id where d.user_id=p_id and d.status='approved' and d.available and d.contact_consent;
 if ph is null then raise exception 'This donor is not available'; end if;
 insert into bd_contact_log(actor,target) values(auth.uid(),p_id); return ph; end$$;
create function bd_reveal_request_contact(p_id uuid) returns text language plpgsql security definer set search_path=public as $$
declare ph text;
begin
 if auth.uid() is null then raise exception 'Log in first'; end if;
 if (select count(*) from bd_contact_log where actor=auth.uid() and created_at>now()-interval '1 hour')>=10 then raise exception 'Limit: 10 phone reveals per hour'; end if;
 select contact_phone into ph from bd_requests where id=p_id and status='verified' and required_date>=current_date;
 if ph is null then raise exception 'This request is closed'; end if;
 insert into bd_contact_log(actor,target) values(auth.uid(),p_id); return ph; end$$;

create function bd_admin_set_donor(p_id uuid,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not bd_is_admin() then raise exception 'Admins only'; end if;
 if p_status not in('approved','rejected','blocked','pending') then raise exception 'Bad status'; end if;
 update bd_donors set status=p_status where user_id=p_id;
 insert into bd_admin_logs(admin,action,target) values(auth.uid(),'donor:'||p_status,p_id); end$$;
create function bd_admin_set_request(p_id uuid,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not bd_is_admin() then raise exception 'Admins only'; end if;
 if p_status not in('verified','rejected','fulfilled','cancelled') then raise exception 'Bad status'; end if;
 update bd_requests set status=p_status where id=p_id;
 insert into bd_admin_logs(admin,action,target) values(auth.uid(),'request:'||p_status,p_id); end$$;

-- function lockdown, scoped to bd_ functions only (never touches other apps)
do $$ declare f record; begin
 for f in select oid::regprocedure as sig from pg_proc where proname like 'bd\_%' and pronamespace='public'::regnamespace loop
  execute 'revoke execute on function '||f.sig||' from public,anon,authenticated'; end loop; end$$;
grant execute on function bd_search_donors(text,text,text),bd_active_requests(),bd_public_stats() to anon,authenticated;
grant execute on function bd_reveal_donor_contact(uuid),bd_reveal_request_contact(uuid),bd_admin_set_donor(uuid,text),bd_admin_set_request(uuid,text),bd_is_admin() to authenticated;
-- Make yourself admin AFTER registering on the site (replace the email):
-- update bd_profiles set role='admin' where id=(select id from auth.users where email='you@example.com');
-- Tell the API to see the new functions immediately (fixes 'not found in the schema cache')
notify pgrst,'reload schema';
