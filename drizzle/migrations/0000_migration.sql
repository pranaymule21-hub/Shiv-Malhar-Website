create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create table public.units (
  id uuid primary key default gen_random_uuid(),
  unit_number text not null unique,
  floor_number int not null check (floor_number between 0 and 4),
  property_type text not null check (property_type in ('Single Room','1RK','1BHK','2BHK')),
  monthly_rent numeric not null check (monthly_rent >= 0),
  security_deposit numeric not null check (security_deposit >= 0),
  status text not null default 'Available' check (status in ('Available','Occupied','Maintenance')),
  description text,
  image_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.units to anon;
grant select, insert, update, delete on public.units to authenticated;
grant all on public.units to service_role;
alter table public.units enable row level security;
create policy "Public can read units" on public.units for select to anon, authenticated using (true);
create policy "Admins can insert units" on public.units for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins can update units" on public.units for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins can delete units" on public.units for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger units_touch before update on public.units for each row execute function public.touch_updated_at();

create table public.site_settings (
  id int primary key default 1 check (id = 1),
  building_name text not null default 'Sunrise Residency',
  owner_phone text not null default '+91 98765 43210',
  whatsapp_number text not null default '919876543210',
  address text not null default '123 Sample Road, Kolkata, West Bengal 700001',
  google_maps_url text not null default 'https://maps.google.com/?q=Kolkata',
  hero_image_url text,
  updated_at timestamptz not null default now()
);
grant select on public.site_settings to anon;
grant select, update on public.site_settings to authenticated;
grant all on public.site_settings to service_role;
alter table public.site_settings enable row level security;
create policy "Public can read settings" on public.site_settings for select to anon, authenticated using (true);
create policy "Admins can update settings" on public.site_settings for update to authenticated using (public.has_role(auth.uid(), 'admin'));
insert into public.site_settings (id) values (1);

create table public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  message text,
  unit_id uuid references public.units(id) on delete set null,
  created_at timestamptz not null default now()
);
grant insert on public.contact_submissions to anon;
grant select, delete on public.contact_submissions to authenticated;
grant all on public.contact_submissions to service_role;
alter table public.contact_submissions enable row level security;
create policy "Anyone can submit" on public.contact_submissions for insert to anon, authenticated with check (true);
create policy "Admins can read submissions" on public.contact_submissions for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins can delete submissions" on public.contact_submissions for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

insert into public.units (unit_number, floor_number, property_type, monthly_rent, security_deposit, status, description) values
('G-01', 0, 'Single Room', 4500, 9000, 'Available', 'Sample listing: cosy single room on the ground floor, ideal for a single working professional. Rent and deposit are sample values — please confirm with the owner.'),
('G-02', 0, '1RK', 6000, 12000, 'Occupied', 'Sample listing: compact 1RK with attached bathroom on the ground floor.'),
('G-03', 0, '1RK', 6200, 12400, 'Available', 'Sample listing: well-ventilated 1RK near the main entrance.'),
('G-04', 0, '1BHK', 9000, 18000, 'Available', 'Sample listing: spacious 1BHK on the ground floor with easy access.'),
('1-01', 1, '1RK', 6500, 13000, 'Available', 'Sample listing: bright 1RK on the first floor with good natural light.'),
('1-02', 1, '1RK', 6500, 13000, 'Occupied', 'Sample listing: first-floor 1RK with balcony access.'),
('1-03', 1, '1BHK', 9500, 19000, 'Available', 'Sample listing: airy 1BHK on the first floor.'),
('1-04', 1, '1BHK', 9800, 19600, 'Maintenance', 'Sample listing: 1BHK currently under maintenance, available soon.'),
('2-01', 2, '1RK', 7000, 14000, 'Available', 'Sample listing: second-floor 1RK with cross ventilation.'),
('2-02', 2, '1BHK', 10000, 20000, 'Available', 'Sample listing: comfortable 1BHK on the second floor.'),
('2-03', 2, '1BHK', 10200, 20400, 'Occupied', 'Sample listing: second-floor 1BHK with balcony.'),
('2-04', 2, '2BHK', 15000, 30000, 'Available', 'Sample listing: large 2BHK on the second floor, suitable for a family.'),
('3-01', 3, '1RK', 7200, 14400, 'Available', 'Sample listing: top-floor 1RK with great views.'),
('3-02', 3, '1BHK', 10500, 21000, 'Available', 'Sample listing: top-floor 1BHK, quiet and private.'),
('3-03', 3, '2BHK', 15500, 31000, 'Available', 'Sample listing: premium 2BHK on the top floor with terrace access.'),
('3-04', 3, '1BHK', 10800, 21600, 'Occupied', 'Sample listing: top-floor 1BHK with ample sunlight.');