// Single source of truth for the database schema (docs/decisions/0005).
// Additive only: never drop tables here. Safe to run on every start (IF NOT EXISTS).
// Personal data (name, email) lives ONLY in guest_contacts and outbox/inbound_replies rows that must hold an address.
/** Idempotent, additive changes for databases created by an earlier version. */
export const MIGRATIONS = ["alter table events add column if not exists ref_code text", "alter table guests add column if not exists host_extra_allowed int not null default 0", "alter table guests add column if not exists host_extra_decided boolean not null default false", "alter table guests add column if not exists removed_by_host boolean not null default false",
  "alter table outbox add column if not exists gmail_message_id text", "alter table outbox add column if not exists thread_id text",
  "alter table inbound_replies add column if not exists thread_id text", "alter table inbound_replies add column if not exists in_reply_to text",
  "do $$ begin if exists (select 1 from pg_constraint where conname = 'outbox_status_check' and pg_get_constraintdef(oid) not like '%blocked%') then alter table outbox drop constraint outbox_status_check; alter table outbox add constraint outbox_status_check check (status in ('queued','sent','failed','suppressed','blocked')); end if; end $$"];

export const SCHEMA_SQL = `
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  event_name text not null,
  venue_capacity int not null,
  host_email text not null,
  caterer_email text,
  reminder_gap_minutes int not null,
  rsvp_window_minutes int not null,
  status text not null default 'running' check (status in ('running','closed','approved','stopped','superseded')),
  started_at timestamptz not null,
  closes_at timestamptz not null,
  closed_at timestamptz,
  clock_offset_seconds int not null default 0,
  dashboard_token text not null unique,
  ref_code text,
  email_mode text not null default 'dry_run',
  actual_attendance int,
  warnings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_event_id on events (event_id); -- NOT unique: every upload is its own event (C4)

create table if not exists guests (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null references events(id) on delete cascade,
  guest_id text not null,
  position int not null default 0,
  vip boolean not null default false,
  reply_status text not null default 'no_reply' check (reply_status in ('coming','declined','unclear','opted_out','no_reply')),
  plus_ones int not null default 0,
  plus_ones_stated boolean not null default false,
  people jsonb not null default '[]'::jsonb,
  reminders_sent int not null default 0,
  clarify_sent int not null default 0,
  reply_time timestamptz,
  seat_status text not null default 'NO_REPLY' check (seat_status in ('ATTENDING','DECLINED','WAITLISTED','NO_REPLY')),
  seats_given int not null default 0,
  waitlisted_plus_ones int not null default 0,
  vip_extra_plus_ones int not null default 0,
  host_extra_allowed int not null default 0,
  host_extra_decided boolean not null default false,
  removed_by_host boolean not null default false,
  seats_told int not null default 0,
  notice text not null default 'none',
  unique (event_pk, guest_id)
);

create table if not exists guest_contacts (
  guest_pk uuid primary key references guests(id) on delete cascade,
  name text not null default '',
  email text not null,
  created_at timestamptz not null default now()
);
create index if not exists guest_contacts_email_lc on guest_contacts (lower(email));

create table if not exists inbound_replies (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid references events(id) on delete cascade,
  guest_pk uuid references guests(id) on delete cascade,
  from_address text not null,
  subject text not null default '',
  body text not null default '',
  received_at timestamptz not null,
  message_id text unique,
  thread_id text,
  in_reply_to text,
  kind text not null default 'reply' check (kind in ('reply','bounce','auto','unmatched','ambiguous','late','after_decline','multi')),
  processed boolean not null default false,
  parsed jsonb,
  outcome text,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists outbox (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid references events(id) on delete cascade,
  guest_pk uuid references guests(id) on delete cascade,
  kind text not null,
  sequence int not null default 1,
  to_address text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed','suppressed','blocked')),
  dry_run boolean not null default true,
  idempotency_key text not null unique,
  attempts int not null default 0,
  claimed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  gmail_message_id text,
  thread_id text
);

create table if not exists scheduled_actions (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null references events(id) on delete cascade,
  guest_pk uuid references guests(id) on delete cascade,
  type text not null check (type in ('reminder','window_close')),
  sequence int not null default 1,
  due_at timestamptz not null,
  done boolean not null default false,
  done_at timestamptz
);
create unique index if not exists scheduled_actions_unique on scheduled_actions
  (event_pk, coalesce(guest_pk, '00000000-0000-0000-0000-000000000000'::uuid), type, sequence);

create table if not exists do_not_contact (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null references events(id) on delete cascade,
  guest_pk uuid not null references guests(id) on delete cascade,
  reason text not null check (reason in ('declined','opted_out')),
  created_at timestamptz not null default now(),
  unique (event_pk, guest_pk)
);

create table if not exists host_review_queue (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null references events(id) on delete cascade,
  guest_pk uuid references guests(id) on delete cascade,
  reply_id uuid references inbound_replies(id) on delete set null,
  reason text not null,
  detail text not null default '',
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text
);

create table if not exists escalations (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null references events(id) on delete cascade,
  guest_pk uuid not null references guests(id) on delete cascade,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  note text,
  unique (event_pk, guest_pk)
);

create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid not null unique references events(id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now(),
  held boolean not null default false,
  hold_note text,
  ack_escalations boolean not null default false,
  approved_at timestamptz,
  caterer_email text,
  host_adjustment int not null default 0,
  host_adjustment_note text,
  caterer_sent_at timestamptz,
  total_sent int
);

create table if not exists llm_calls (
  id uuid primary key default gen_random_uuid(),
  event_pk uuid references events(id) on delete set null,
  reply_id uuid references inbound_replies(id) on delete set null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_inr numeric(12,4) not null default 0,
  ok boolean not null default true,
  error text,
  attempt int not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  event_pk uuid references events(id) on delete cascade,
  at timestamptz not null default now(),
  level text not null default 'info' check (level in ('info','warn','error')),
  type text not null,
  message text not null,
  data jsonb
);
create index if not exists audit_log_event on audit_log (event_pk, id);

-- Row level security on, no policies: the public anon key can read nothing. The server uses the connection string.
alter table events enable row level security;
alter table guests enable row level security;
alter table guest_contacts enable row level security;
alter table inbound_replies enable row level security;
alter table outbox enable row level security;
alter table scheduled_actions enable row level security;
alter table do_not_contact enable row level security;
alter table host_review_queue enable row level security;
alter table escalations enable row level security;
alter table approvals enable row level security;
alter table llm_calls enable row level security;
alter table audit_log enable row level security;
`;
