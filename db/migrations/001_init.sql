create table campaign (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  org_name text not null,
  campaign_name text not null,
  product_name text not null,
  logo_url text,
  mode text not null default 'direct' check (mode in ('direct','shared')),
  currency text not null default 'SAR' check (currency = 'SAR'),
  meal_price_halalas integer not null check (meal_price_halalas > 0),
  default_capacity integer not null check (default_capacity between 1 and 200),
  hold_minutes integer not null default 10 check (hold_minutes between 1 and 60),
  shared_goal integer not null default 0 check (shared_goal >= 0),
  is_demo boolean not null default false,
  live boolean not null default false,
  license_no text, approved_channel text, privacy_url text, refund_url text, contact text,
  schedule_approved boolean not null default false,
  gateway_verified_at timestamptz,
  created_at timestamptz not null default now()
);
create table site (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaign on delete cascade,
  slug text not null, name text not null, district text not null, city text not null,
  closed boolean not null default false,
  photo_url text, photo_approved boolean not null default false,
  sort integer not null default 0,
  unique (campaign_id, slug)
);
create table day (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaign on delete cascade,
  date date not null, label text not null,
  approved boolean not null default false,
  unique (campaign_id, date)
);
create table site_day (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references site on delete cascade,
  day_id uuid not null references day on delete cascade,
  closes_at timestamptz not null,
  closed boolean not null default false,
  price_halalas integer check (price_halalas > 0),
  unique (site_id, day_id)
);
create table iftar_table (
  id uuid primary key default gen_random_uuid(),
  site_day_id uuid not null references site_day on delete cascade,
  number integer not null check (number > 0),
  code text not null unique,
  closed boolean not null default false,
  unique (site_day_id, number)
);
create table seat (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references iftar_table on delete cascade,
  number integer not null check (number > 0),
  retired boolean not null default false,
  unique (table_id, number)
);

create table orders (
  id uuid primary key,
  ref text not null unique,
  token_hash text not null unique,
  campaign_id uuid not null references campaign on delete cascade,
  site_day_id uuid references site_day on delete cascade,
  mode text not null check (mode in ('direct','shared')),
  status text not null check (status in ('held','pending_payment','paid','failed','cancelled','expired','review','refunded')),
  meal_count integer not null check (meal_count > 0),
  unit_price_halalas integer not null check (unit_price_halalas > 0),
  total_halalas integer not null,
  currency text not null,
  idempotency_key text not null unique,
  request_hash text not null,
  hold_expires_at timestamptz,
  utm jsonb not null default '{}',
  is_demo boolean not null default false,
  official_receipt_url text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check (total_halalas = meal_count * unit_price_halalas)
);
create index orders_status_idx on orders (status, hold_expires_at);

create table allocation (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  seat_id uuid not null references seat on delete restrict,
  state text not null check (state in ('held','funded','released','refunded')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (state <> 'held' or expires_at is not null),
  unique (order_id, seat_id)
);
-- الضمانة الأساسية: لا يحمل الموضع أكثر من تخصيص فعّال واحد مهما تزامنت الطلبات
create unique index allocation_one_active on allocation (seat_id) where state in ('held','funded');

create table payment (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  attempt integer not null,
  provider text not null,
  provider_ref text,
  amount_halalas integer not null, currency text not null,
  status text not null check (status in ('initiated','captured','failed','cancelled','review','refunded')),
  checkout_url text,
  created_at timestamptz not null default now(),
  captured_at timestamptz,
  unique (order_id, attempt),
  unique (provider, provider_ref)
);
create unique index payment_one_open on payment (order_id) where status = 'initiated';
create unique index payment_one_captured on payment (order_id) where status = 'captured';

create table payment_event (
  id uuid primary key default gen_random_uuid(),
  provider text not null, event_id text not null, provider_ref text not null,
  status text not null, amount_halalas integer not null, currency text not null,
  outcome text not null,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);
create table review_case (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid unique references payment on delete cascade,
  order_id uuid references orders on delete cascade,
  provider text not null, provider_ref text not null,
  reason text not null check (reason in ('amount_mismatch','currency_mismatch','late_capture','captured_after_cancel','duplicate_capture','unknown_reference')),
  received_halalas integer not null, currency text not null,
  status text not null default 'open' check (status in ('open','refunded','allocated')),
  note text, created_at timestamptz not null default now(), resolved_at timestamptz,
  unique (provider, provider_ref)
);
create table refund (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references payment on delete cascade,
  review_case_id uuid references review_case on delete cascade,
  amount_halalas integer not null check (amount_halalas > 0),
  external_ref text not null, note text,
  created_at timestamptz not null default now(),
  unique (payment_id), unique (review_case_id)
);

create table field_report (
  id uuid primary key default gen_random_uuid(),
  site_day_id uuid not null references site_day on delete cascade,
  stage text not null check (stage in ('prepared','distributed')),
  meals integer not null check (meals >= 0),
  evidence text not null, recorded_by uuid, recorded_at timestamptz not null default now(),
  unique (site_day_id, stage)
);
create table admin_user (
  id uuid primary key default gen_random_uuid(),
  username text not null unique, display_name text not null,
  role text not null check (role in ('manager','finance','field')),
  password_hash text not null, is_demo boolean not null default false
);
create table admin_session (
  token_hash text primary key,
  user_id uuid not null references admin_user on delete cascade,
  expires_at timestamptz not null
);
create table audit_log (
  id bigint generated always as identity primary key,
  actor text not null, action text not null, target text not null, detail jsonb not null default '{}',
  at timestamptz not null default now()
);
create table analytics_event (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references campaign on delete cascade,
  session_id text not null, type text not null check (type in ('page_open','selection_start','checkout_start','share')),
  source text not null default 'direct',
  at timestamptz not null default now(),
  unique (session_id, type)
);
-- يستخدمه محاكي الدفع وحده، ولا يُكتب فيه عند ضبط مزود حقيقي
create table mock_payment (
  provider_ref text primary key,
  amount_halalas integer not null, currency text not null, return_url text not null,
  outcome text not null default 'open' check (outcome in ('open','captured','failed','cancelled')),
  settled_amount_halalas integer
);
