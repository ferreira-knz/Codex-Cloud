-- db/schemas.sql (PostgreSQL / Supabase)

-- --------------------------------------------------------------------
-- 1. Função de updated_at, usada por todas as tabelas
-- --------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- --------------------------------------------------------------------
-- 2. Tipos
-- --------------------------------------------------------------------
create type property_stage as enum ('received','downloaded','awaiting_edit','edited','ready_to_send','sent','confirmed');
create type batch_status as enum ('received','downloaded','awaiting_edit','edited','ready_to_send','sent','confirmed','pending_identification','failed');
create type photo_status as enum ('pending_download','downloaded','corrupted','editing','edited','edit_failed','uploaded');
create type exception_type as enum ('missing_property_code','ambiguous_batch','unrecoverable_photo','edit_failed','property_not_found_imoview','upload_failed','cover_not_confirmed','count_mismatch');
create type user_role as enum ('owner','manager');

-- --------------------------------------------------------------------
-- 3. Tabelas, com Row Level Security ligado
-- --------------------------------------------------------------------

create table public.profiles (
  id uuid primary key,
  full_name text not null,
  role user_role not null default 'manager',
  telegram_chat_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.brokers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  telegram_user_id bigint not null unique,
  telegram_username text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.brokers enable row level security;
create trigger trg_brokers_updated_at
  before update on public.brokers
  for each row execute function public.set_updated_at();

create table public.imoview_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  api_base_url text not null,
  api_key_secret_name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.imoview_accounts enable row level security;
create trigger trg_imoview_accounts_updated_at
  before update on public.imoview_accounts
  for each row execute function public.set_updated_at();

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  property_code text not null,
  imoview_account_id uuid not null,
  imoview_property_id text,
  title text,
  current_stage property_stage not null default 'received',
  cover_confirmed boolean not null default false,
  last_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (imoview_account_id, property_code)
);
alter table public.properties enable row level security;
create index idx_properties_current_stage on public.properties (current_stage);
create index idx_properties_updated_at_desc on public.properties (updated_at desc);
create index idx_properties_imoview_account_id on public.properties (imoview_account_id);
create trigger trg_properties_updated_at
  before update on public.properties
  for each row execute function public.set_updated_at();

create table public.telegram_messages (
  id uuid primary key default gen_random_uuid(),
  telegram_update_id bigint not null unique,
  telegram_message_id bigint not null,
  telegram_chat_id bigint not null,
  broker_id uuid,
  media_group_id text,
  message_text text,
  detected_property_code text,
  has_photo boolean not null default false,
  sent_at timestamptz not null,
  processed boolean not null default false,
  raw_payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.telegram_messages enable row level security;
create index idx_telegram_messages_telegram_chat_id_sent_at on public.telegram_messages (telegram_chat_id, sent_at);
create index idx_telegram_messages_media_group_id on public.telegram_messages (media_group_id);
create index idx_telegram_messages_processed on public.telegram_messages (processed) where processed = false;
create index idx_telegram_messages_broker_id on public.telegram_messages (broker_id);
create trigger trg_telegram_messages_updated_at
  before update on public.telegram_messages
  for each row execute function public.set_updated_at();

create table public.editing_standards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  prompt text not null,
  remove_clutter boolean not null default true,
  fix_lighting boolean not null default true,
  fix_colors boolean not null default true,
  ai_model text not null default 'gpt-image',
  is_active boolean not null default false,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.editing_standards enable row level security;
create unique index idx_editing_standards_is_active on public.editing_standards (is_active) where is_active = true;
create index idx_editing_standards_approved_by on public.editing_standards (approved_by);
create trigger trg_editing_standards_updated_at
  before update on public.editing_standards
  for each row execute function public.set_updated_at();

create table public.photo_batches (
  id uuid primary key default gen_random_uuid(),
  property_id uuid,
  broker_id uuid,
  telegram_chat_id bigint not null,
  detected_property_code text,
  status batch_status not null default 'received',
  expected_photo_count int not null default 0 check (expected_photo_count >= 0),
  cover_photo_id uuid,
  cover_source text not null default 'default_first' check (cover_source in ('default_first','manager_choice')),
  editing_standard_id uuid,
  original_zip_path text,
  edited_zip_path text,
  retry_count int not null default 0 check (retry_count >= 0),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.photo_batches enable row level security;
create index idx_photo_batches_status on public.photo_batches (status);
create index idx_photo_batches_telegram_chat_id_created_at on public.photo_batches (telegram_chat_id, created_at);
create index idx_photo_batches_property_id on public.photo_batches (property_id);
create index idx_photo_batches_broker_id on public.photo_batches (broker_id);
create index idx_photo_batches_editing_standard_id on public.photo_batches (editing_standard_id);
create trigger trg_photo_batches_updated_at
  before update on public.photo_batches
  for each row execute function public.set_updated_at();

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  telegram_message_id uuid,
  telegram_file_id text not null,
  telegram_file_unique_id text not null,
  sequence_number int not null check (sequence_number >= 0),
  display_order int not null check (display_order >= 0),
  original_path text,
  edited_path text,
  original_sha256 text,
  width int,
  height int,
  file_size_bytes bigint,
  status photo_status not null default 'pending_download',
  download_attempts int not null default 0,
  edit_attempts int not null default 0,
  imoview_photo_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, sequence_number),
  unique (batch_id, telegram_file_unique_id)
);
alter table public.photos enable row level security;
create index idx_photos_batch_id_display_order on public.photos (batch_id, display_order);
create index idx_photos_status on public.photos (status);
create index idx_photos_batch_id on public.photos (batch_id);
create index idx_photos_telegram_message_id on public.photos (telegram_message_id);
create trigger trg_photos_updated_at
  before update on public.photos
  for each row execute function public.set_updated_at();

create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  photo_id uuid,
  job_type text not null check (job_type in ('download','verify','edit','package','upload','confirm')),
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  run_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.processing_jobs enable row level security;
create index idx_processing_jobs_status_run_after on public.processing_jobs (status, run_after);
create index idx_processing_jobs_job_type on public.processing_jobs (job_type);
create index idx_processing_jobs_batch_id on public.processing_jobs (batch_id);
create index idx_processing_jobs_photo_id on public.processing_jobs (photo_id);
create trigger trg_processing_jobs_updated_at
  before update on public.processing_jobs
  for each row execute function public.set_updated_at();

create table public.batch_exceptions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  photo_id uuid,
  exception_type exception_type not null,
  message text not null,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolution_note text,
  resolved_by uuid,
  resolved_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.batch_exceptions enable row level security;
create index idx_batch_exceptions_status_created_at_desc on public.batch_exceptions (status, created_at desc);
create index idx_batch_exceptions_exception_type on public.batch_exceptions (exception_type);
create index idx_batch_exceptions_batch_id on public.batch_exceptions (batch_id);
create index idx_batch_exceptions_photo_id on public.batch_exceptions (photo_id);
create index idx_batch_exceptions_resolved_by on public.batch_exceptions (resolved_by);
create trigger trg_batch_exceptions_updated_at
  before update on public.batch_exceptions
  for each row execute function public.set_updated_at();

create table public.stage_history (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  property_id uuid,
  from_status batch_status,
  to_status batch_status not null,
  actor text not null check (actor in ('automation','manager')),
  actor_user_id uuid,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.stage_history enable row level security;
create index idx_stage_history_batch_id_created_at on public.stage_history (batch_id, created_at);
create index idx_stage_history_property_id_created_at_desc on public.stage_history (property_id, created_at desc);
create index idx_stage_history_batch_id on public.stage_history (batch_id);
create index idx_stage_history_property_id on public.stage_history (property_id);
create index idx_stage_history_actor_user_id on public.stage_history (actor_user_id);
create trigger trg_stage_history_updated_at
  before update on public.stage_history
  for each row execute function public.set_updated_at();

create table public.imoview_sync_logs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  property_id uuid not null,
  operation text not null check (operation in ('lookup','upload_photo','set_cover','verify')),
  success boolean not null,
  http_status int,
  response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.imoview_sync_logs enable row level security;
create index idx_imoview_sync_logs_property_id_created_at_desc on public.imoview_sync_logs (property_id, created_at desc);
create index idx_imoview_sync_logs_success on public.imoview_sync_logs (success);
create index idx_imoview_sync_logs_batch_id on public.imoview_sync_logs (batch_id);
create index idx_imoview_sync_logs_property_id on public.imoview_sync_logs (property_id);
create trigger trg_imoview_sync_logs_updated_at
  before update on public.imoview_sync_logs
  for each row execute function public.set_updated_at();

create table public.app_settings (
  id uuid primary key default gen_random_uuid(),
  singleton int not null default 1 unique check (singleton = 1),
  batch_close_minutes int not null default 10 check (batch_close_minutes > 0),
  max_retries int not null default 3 check (max_retries >= 0),
  default_cover_rule text not null default 'first_photo',
  notify_manager_telegram boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------
-- 4. Relacionamentos
-- --------------------------------------------------------------------
alter table public.profiles add constraint profiles_id_fkey
  foreign key (id) references auth.users(id) on delete cascade;
alter table public.properties add constraint properties_imoview_account_id_fkey
  foreign key (imoview_account_id) references public.imoview_accounts(id) on delete restrict;
alter table public.telegram_messages add constraint telegram_messages_broker_id_fkey
  foreign key (broker_id) references public.brokers(id) on delete set null;
alter table public.editing_standards add constraint editing_standards_approved_by_fkey
  foreign key (approved_by) references public.profiles(id) on delete set null;
alter table public.photo_batches add constraint photo_batches_property_id_fkey
  foreign key (property_id) references public.properties(id) on delete set null;
alter table public.photo_batches add constraint photo_batches_broker_id_fkey
  foreign key (broker_id) references public.brokers(id) on delete set null;
alter table public.photo_batches add constraint photo_batches_editing_standard_id_fkey
  foreign key (editing_standard_id) references public.editing_standards(id) on delete set null;
alter table public.photos add constraint photos_batch_id_fkey
  foreign key (batch_id) references public.photo_batches(id) on delete cascade;
alter table public.photos add constraint photos_telegram_message_id_fkey
  foreign key (telegram_message_id) references public.telegram_messages(id) on delete set null;
alter table public.processing_jobs add constraint processing_jobs_batch_id_fkey
  foreign key (batch_id) references public.photo_batches(id) on delete cascade;
alter table public.processing_jobs add constraint processing_jobs_photo_id_fkey
  foreign key (photo_id) references public.photos(id) on delete cascade;
alter table public.batch_exceptions add constraint batch_exceptions_batch_id_fkey
  foreign key (batch_id) references public.photo_batches(id) on delete cascade;
alter table public.batch_exceptions add constraint batch_exceptions_photo_id_fkey
  foreign key (photo_id) references public.photos(id) on delete set null;
alter table public.batch_exceptions add constraint batch_exceptions_resolved_by_fkey
  foreign key (resolved_by) references public.profiles(id) on delete set null;
alter table public.stage_history add constraint stage_history_batch_id_fkey
  foreign key (batch_id) references public.photo_batches(id) on delete cascade;
alter table public.stage_history add constraint stage_history_property_id_fkey
  foreign key (property_id) references public.properties(id) on delete set null;
alter table public.stage_history add constraint stage_history_actor_user_id_fkey
  foreign key (actor_user_id) references public.profiles(id) on delete set null;
alter table public.imoview_sync_logs add constraint imoview_sync_logs_batch_id_fkey
  foreign key (batch_id) references public.photo_batches(id) on delete cascade;
alter table public.imoview_sync_logs add constraint imoview_sync_logs_property_id_fkey
  foreign key (property_id) references public.properties(id) on delete cascade;

-- --------------------------------------------------------------------
-- 5. Funções usadas pelas regras de acesso
-- --------------------------------------------------------------------
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.profiles p where p.id = auth.uid()); $$;

create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'); $$;

-- --------------------------------------------------------------------
-- 6. Regras de acesso
-- --------------------------------------------------------------------

create policy "profiles_select" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_owner());
create policy "profiles_update" on public.profiles
  for update to authenticated using (id = auth.uid() or public.is_owner()) with check (id = auth.uid() or public.is_owner());
create policy "profiles_delete" on public.profiles
  for delete to authenticated using (public.is_owner());

create policy "brokers_select" on public.brokers
  for select to authenticated using (public.is_staff());
create policy "brokers_insert" on public.brokers
  for insert to authenticated with check (public.is_staff());
create policy "brokers_update" on public.brokers
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "brokers_delete" on public.brokers
  for delete to authenticated using (public.is_owner());

create policy "imoview_accounts_select" on public.imoview_accounts
  for select to authenticated using (public.is_staff());
create policy "imoview_accounts_insert" on public.imoview_accounts
  for insert to authenticated with check (public.is_owner());
create policy "imoview_accounts_update" on public.imoview_accounts
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "imoview_accounts_delete" on public.imoview_accounts
  for delete to authenticated using (public.is_owner());

create policy "properties_select" on public.properties
  for select to authenticated using (public.is_staff());
create policy "properties_insert" on public.properties
  for insert to authenticated with check (public.is_staff());
create policy "properties_update" on public.properties
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "properties_delete" on public.properties
  for delete to authenticated using (public.is_owner());

create policy "telegram_messages_select" on public.telegram_messages
  for select to authenticated using (public.is_staff());

create policy "editing_standards_select" on public.editing_standards
  for select to authenticated using (public.is_staff());
create policy "editing_standards_insert" on public.editing_standards
  for insert to authenticated with check (public.is_staff());
create policy "editing_standards_update" on public.editing_standards
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "editing_standards_delete" on public.editing_standards
  for delete to authenticated using (public.is_owner() and is_active = false);

create policy "photo_batches_select" on public.photo_batches
  for select to authenticated using (public.is_staff());
create policy "photo_batches_update" on public.photo_batches
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "photo_batches_delete" on public.photo_batches
  for delete to authenticated using (public.is_owner());

create policy "photos_select" on public.photos
  for select to authenticated using (public.is_staff());
create policy "photos_update" on public.photos
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "photos_delete" on public.photos
  for delete to authenticated using (public.is_owner());

create policy "processing_jobs_select" on public.processing_jobs
  for select to authenticated using (public.is_staff());

create policy "batch_exceptions_select" on public.batch_exceptions
  for select to authenticated using (public.is_staff());
create policy "batch_exceptions_update" on public.batch_exceptions
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "stage_history_select" on public.stage_history
  for select to authenticated using (public.is_staff());

create policy "imoview_sync_logs_select" on public.imoview_sync_logs
  for select to authenticated using (public.is_staff());

create policy "app_settings_select" on public.app_settings
  for select to authenticated using (public.is_staff());
create policy "app_settings_update" on public.app_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
