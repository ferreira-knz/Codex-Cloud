BEGIN;-- db/schemas.sql (PostgreSQL / Supabase)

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

-- Fundação: identidades convidadas, nunca signup comum ou role de user_metadata.
create or replace function public.handle_invited_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.invited_at is not null then
    if TG_OP = 'INSERT' then
      insert into public.profiles(id, full_name, role)
      values(new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), new.email, 'Gestor'), 'manager')
      on conflict (id) do nothing;
    elsif old.invited_at is null then
      insert into public.profiles(id, full_name, role)
      values(new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), new.email, 'Gestor'), 'manager')
      on conflict (id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_auth_users_invited_profile after insert or update of invited_at on auth.users
for each row execute function public.handle_invited_user();

create or replace function public.protect_profile_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.id is distinct from old.id then
    raise exception 'A identidade do perfil não pode ser alterada';
  end if;
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_owner() then
    raise exception 'Somente o dono pode alterar papéis';
  end if;
  return new;
end;
$$;
create trigger trg_profiles_protect_identity before update on public.profiles
for each row execute function public.protect_profile_identity();

create or replace function public.log_stage_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if old.status is not distinct from new.status then return new; end if;
  end if;
  insert into public.stage_history(batch_id,property_id,from_status,to_status,actor,actor_user_id)
  values(new.id,new.property_id,case when TG_OP='INSERT' then null else old.status end,new.status,
    case when auth.uid() is null then 'automation' else 'manager' end,auth.uid());
  return new;
end;
$$;
create trigger trg_photo_batches_stage_history after insert or update of status on public.photo_batches
for each row execute function public.log_stage_change();

-- Até as RPCs validadas da fase 2, o painel não pode escrever no pipeline.
revoke insert, update, delete on public.photo_batches, public.photos, public.properties from authenticated, anon;
revoke insert, update, delete on public.stage_history from authenticated, anon;
revoke all on function public.handle_invited_user(), public.protect_profile_identity(), public.log_stage_change() from public, anon, authenticated;

insert into storage.buckets(id,name,public) values
('photos-original','photos-original',false),
('photos-edited','photos-edited',false),
('batch-zips','batch-zips',false);
create policy ahava_staff_read on storage.objects for select to authenticated
using (bucket_id in ('photos-original','photos-edited','batch-zips') and public.is_staff());
-- Nenhuma policy de escrita: apenas service_role nas Edge Functions.
insert into public.app_settings(singleton) values(1);
-- TRUNCATE ignora RLS e pode apagar tabelas relacionadas via CASCADE.
revoke truncate on public.profiles, public.brokers, public.imoview_accounts,
  public.properties, public.telegram_messages, public.editing_standards,
  public.photo_batches, public.photos, public.processing_jobs,
  public.batch_exceptions, public.stage_history, public.imoview_sync_logs,
  public.app_settings from anon, authenticated;
-- Permissões explícitas para projetos sem grants automáticos da Data API.
grant usage on schema public to authenticated, service_role;
grant select on public.profiles, public.brokers, public.imoview_accounts,
  public.properties, public.telegram_messages, public.editing_standards,
  public.photo_batches, public.photos, public.processing_jobs,
  public.batch_exceptions, public.stage_history, public.imoview_sync_logs,
  public.app_settings to authenticated;
grant update, delete on public.profiles to authenticated;
grant insert, update, delete on public.brokers, public.imoview_accounts,
  public.editing_standards to authenticated;
grant update on public.app_settings, public.batch_exceptions to authenticated;
grant all on public.profiles, public.brokers, public.imoview_accounts,
  public.properties, public.telegram_messages, public.editing_standards,
  public.photo_batches, public.photos, public.processing_jobs,
  public.batch_exceptions, public.stage_history, public.imoview_sync_logs,
  public.app_settings to service_role;
revoke all on function public.is_staff(), public.is_owner() from public, anon;
grant execute on function public.is_staff(), public.is_owner() to authenticated, service_role;
-- Fase 2: recepção transacional do Telegram (instalação nova).

ALTER TABLE public.photo_batches ADD COLUMN telegram_user_id bigint, ADD COLUMN telegram_topic_id bigint NOT NULL DEFAULT 0, ADD COLUMN media_group_id text;

ALTER TABLE public.telegram_messages ADD COLUMN batch_id uuid REFERENCES public.photo_batches(id);

CREATE INDEX idx_batch_telegram_scope ON public.photo_batches(telegram_chat_id,telegram_user_id,telegram_topic_id,created_at DESC);

CREATE INDEX idx_messages_batch ON public.telegram_messages(batch_id);

CREATE OR REPLACE FUNCTION public.ingest_telegram_update(p_update jsonb) RETURNS jsonb

LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$

DECLARE

 m jsonb:=p_update->'message'; msg public.telegram_messages; b public.photo_batches; broker public.brokers;

 uid bigint:=(p_update->>'update_id')::bigint; chat bigint:=(m->'chat'->>'id')::bigint;

 sender bigint:=(m->'from'->>'id')::bigint; topic bigint:=coalesce((m->>'message_thread_id')::bigint,0);

 txt text:=coalesce(m->>'caption',m->>'text',''); code text; codes text[]; f jsonb; pid uuid;

 sent timestamptz:=to_timestamp((m->>'date')::double precision); ambiguous boolean:=false; n int;

BEGIN

 IF m IS NULL OR uid IS NULL OR chat IS NULL OR sender IS NULL THEN RAISE EXCEPTION 'invalid update'; END IF;

 PERFORM pg_advisory_xact_lock(hashtextextended(chat::text||':'||sender::text||':'||topic::text,0));

 IF EXISTS(SELECT 1 FROM public.telegram_messages WHERE telegram_update_id=uid) THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;

 SELECT * INTO broker FROM public.brokers WHERE telegram_user_id=sender;

 SELECT array_agg(DISTINCT upper(x[1])) INTO codes FROM regexp_matches(txt,'\m(?:im[oó]vel|c[oó]digo|ref(?:er[eê]ncia)?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,39})(?![A-Za-z0-9_-])','gi') x WHERE x[1] ~ '[0-9]';

 IF codes IS NULL AND trim(txt) ~ '^[0-9]{1,20}$' THEN codes:=ARRAY[trim(txt)]; END IF;

 ambiguous:=coalesce(cardinality(codes)>1,false); IF cardinality(codes)=1 THEN code:=codes[1]; END IF;

 SELECT value INTO f FROM jsonb_array_elements(coalesce(m->'photo','[]')) ORDER BY ((value->>'width')::bigint*(value->>'height')::bigint) DESC LIMIT 1;

 IF f IS NULL AND m->'document'->>'mime_type' LIKE 'image/%' THEN f:=m->'document'; END IF;

 INSERT INTO public.telegram_messages(telegram_update_id,telegram_message_id,telegram_chat_id,broker_id,media_group_id,message_text,detected_property_code,has_photo,sent_at,raw_payload)

 VALUES(uid,(m->>'message_id')::bigint,chat,broker.id,m->>'media_group_id',txt,code,f IS NOT NULL,sent,p_update) RETURNING * INTO msg;

 -- Pure commands/service messages are audited, without empty batches.

 IF f IS NULL AND code IS NULL AND NOT ambiguous THEN UPDATE public.telegram_messages SET processed=true WHERE id=msg.id; RETURN jsonb_build_object('ok',true,'duplicate',false); END IF;

 SELECT * INTO b FROM public.photo_batches WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND ((m->>'media_group_id' IS NOT NULL AND media_group_id=m->>'media_group_id') OR (m->>'media_group_id' IS NULL AND closed_at IS NULL AND media_group_id IS NULL))

 AND status IN ('received','pending_identification')

 AND sent >= coalesce((SELECT min(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)-interval '5 seconds'

 AND sent <= coalesce((SELECT max(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)

   +make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL AND code IS NOT NULL AND b.detected_property_code IS NOT NULL AND b.detected_property_code<>code THEN

 IF b.media_group_id IS NOT NULL THEN ambiguous:=true; ELSE UPDATE public.photo_batches SET closed_at=now() WHERE id=b.id; b:=NULL; END IF;

 END IF;

 IF b.id IS NULL AND m->>'media_group_id' IS NOT NULL AND NOT ambiguous THEN

 -- A text code immediately before an album supplies context only while its empty batch is open.

 SELECT * INTO b FROM public.photo_batches WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND closed_at IS NULL AND media_group_id IS NULL AND expected_photo_count=0 AND detected_property_code IS NOT NULL AND (code IS NULL OR detected_property_code=code)

 AND sent BETWEEN (SELECT min(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id) AND (SELECT max(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id)+make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL THEN UPDATE public.photo_batches SET media_group_id=m->>'media_group_id' WHERE id=b.id; END IF;

 END IF;

 IF m->>'media_group_id' IS NOT NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND media_group_id IS NULL AND expected_photo_count=0 AND closed_at IS NULL AND id IS DISTINCT FROM b.id;

 END IF;

 IF b.id IS NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic AND closed_at IS NULL AND (code IS NOT NULL AND detected_property_code IS DISTINCT FROM code);

 INSERT INTO public.photo_batches(telegram_chat_id,telegram_user_id,telegram_topic_id,media_group_id,broker_id,detected_property_code,status)

 VALUES(chat,sender,topic,m->>'media_group_id',broker.id,code,CASE WHEN coalesce(broker.is_active,false) AND NOT ambiguous THEN 'received'::public.batch_status ELSE 'pending_identification'::public.batch_status END) RETURNING * INTO b;

 ELSIF b.detected_property_code IS NULL AND code IS NOT NULL AND NOT ambiguous THEN UPDATE public.photo_batches SET detected_property_code=code WHERE id=b.id;

 END IF;

 IF ambiguous OR NOT coalesce(broker.is_active,false) THEN

 UPDATE public.photo_batches SET status='pending_identification' WHERE id=b.id;

 INSERT INTO public.batch_exceptions(batch_id,exception_type,message)

 SELECT b.id,CASE WHEN ambiguous THEN 'ambiguous_batch'::public.exception_type ELSE 'missing_property_code'::public.exception_type END,

 CASE WHEN ambiguous THEN 'Mais de um código no lote; identificação manual necessária' ELSE 'remetente não cadastrado ou inativo' END

 WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open');

 END IF;

 UPDATE public.telegram_messages SET batch_id=b.id,processed=true WHERE id=msg.id;

 IF f IS NOT NULL THEN

 SELECT coalesce(max(sequence_number),0)+1 INTO n FROM public.photos WHERE batch_id=b.id;

 INSERT INTO public.photos(batch_id,telegram_message_id,telegram_file_id,telegram_file_unique_id,sequence_number,display_order)

 VALUES(b.id,msg.id,f->>'file_id',f->>'file_unique_id',n,n) ON CONFLICT(batch_id,telegram_file_unique_id) DO NOTHING RETURNING id INTO pid;

 -- Shift to a disjoint positive range before ordering by Telegram message ID.

 UPDATE public.photos SET sequence_number=sequence_number+n+1 WHERE batch_id=b.id;

 WITH ranked AS (SELECT p.id,row_number() OVER(ORDER BY t.telegram_message_id,p.id)::int r FROM public.photos p JOIN public.telegram_messages t ON t.id=p.telegram_message_id WHERE p.batch_id=b.id)

 UPDATE public.photos p SET sequence_number=r.r,display_order=r.r FROM ranked r WHERE p.id=r.id;

 UPDATE public.photo_batches SET expected_photo_count=(SELECT count(*) FROM public.photos WHERE batch_id=b.id) WHERE id=b.id;

 END IF;

 RETURN jsonb_build_object('ok',true,'duplicate',false,'batch_id',b.id,'photo_id',pid);

END $$;

REVOKE ALL ON FUNCTION public.ingest_telegram_update(jsonb) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_telegram_update(jsonb) TO service_role;

-- Phase 2: automatic closure, download leases and frozen intake.

ALTER TABLE public.photo_batches ADD COLUMN intake_finalized_at timestamptz;
ALTER TABLE public.processing_jobs ADD COLUMN lease_token uuid, ADD COLUMN locked_at timestamptz;
CREATE UNIQUE INDEX jobs_download_once ON public.processing_jobs(photo_id) WHERE job_type='download';
CREATE UNIQUE INDEX jobs_verify_once ON public.processing_jobs(batch_id) WHERE job_type='verify';
CREATE FUNCTION public.close_due_batches(p_limit integer DEFAULT 50) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE b public.photo_batches; idle timestamptz; n integer:=0; missing integer:=0; acct uuid; prop uuid;
BEGIN
 FOR b IN SELECT * FROM public.photo_batches WHERE status='received' AND intake_finalized_at IS NULL AND expected_photo_count>0 AND (SELECT greatest(max(t.created_at),max(t.sent_at)) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id)<=now()-make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1)) ORDER BY created_at LIMIT greatest(1,least(p_limit,100)) LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(b.telegram_chat_id::text||':'||b.telegram_user_id::text||':'||b.telegram_topic_id::text,0)) THEN CONTINUE; END IF;
  SELECT * INTO b FROM public.photo_batches WHERE id=b.id AND status='received' AND intake_finalized_at IS NULL FOR UPDATE SKIP LOCKED;
  IF b.id IS NULL THEN CONTINUE; END IF;
  SELECT greatest(max(created_at),max(sent_at)) INTO idle FROM public.telegram_messages WHERE batch_id=b.id;
  IF idle IS NULL OR idle>now()-make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1)) THEN CONTINUE; END IF;
  IF b.expected_photo_count=0 THEN CONTINUE; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.brokers WHERE id=b.broker_id AND is_active) OR b.detected_property_code IS NULL OR EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open') THEN
   UPDATE public.photo_batches SET status='pending_identification',closed_at=coalesce(closed_at,now()),intake_finalized_at=now() WHERE id=b.id;
   INSERT INTO public.batch_exceptions(batch_id,exception_type,message) SELECT b.id,'missing_property_code','Identification or active broker required' WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open');
   missing:=missing+1; CONTINUE;
  END IF;
  acct:=NULL; prop:=b.property_id;
  IF (SELECT count(*) FROM public.imoview_accounts WHERE is_default)=1 THEN
   SELECT id INTO acct FROM public.imoview_accounts WHERE is_default;
   INSERT INTO public.properties(property_code,imoview_account_id) VALUES(b.detected_property_code,acct) ON CONFLICT(imoview_account_id,property_code) DO UPDATE SET property_code=excluded.property_code RETURNING id INTO prop;
  END IF;
  UPDATE public.photo_batches SET closed_at=coalesce(closed_at,now()),intake_finalized_at=now(),property_id=prop WHERE id=b.id;
  INSERT INTO public.processing_jobs(batch_id,photo_id,job_type,max_attempts)
   SELECT b.id,p.id,'download',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1) FROM public.photos p WHERE batch_id=b.id AND status='pending_download' ON CONFLICT DO NOTHING;
  n:=n+1;
 END LOOP;
 RETURN jsonb_build_object('closed',n,'pending_identification',missing,'ambiguous',0);
END $$;
CREATE FUNCTION public.fail_download_job(p_job_id uuid,p_lease_token uuid,p_error_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; code text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token THEN RAISE EXCEPTION 'stale lease'; END IF;
 code:=CASE WHEN p_error_code IN ('telegram_failed','storage_failed','invalid_image','too_large','integrity_failed','lease_expired') THEN p_error_code ELSE 'download_failed' END;
 UPDATE public.processing_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,run_after=now()+make_interval(mins=>power(2,least(attempts,10))::int),last_error=code,lease_token=NULL,locked_at=NULL WHERE id=j.id;
 UPDATE public.photos SET last_error=code WHERE id=j.photo_id;
 IF j.attempts>=j.max_attempts THEN
  UPDATE public.photo_batches SET status='failed' WHERE id=j.batch_id;
  INSERT INTO public.batch_exceptions(batch_id,photo_id,exception_type,message) SELECT j.batch_id,j.photo_id,'unrecoverable_photo',code WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE photo_id=j.photo_id AND status='open');
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
CREATE FUNCTION public.claim_download_job(p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type='download' AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.fail_download_job(j.id,j.lease_token,'lease_expired');
 END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type='download' AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND b.intake_finalized_at IS NOT NULL AND b.status='received' AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') AND (p_job_id IS NULL OR q.id=p_job_id) ORDER BY q.created_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,lease_token=gen_random_uuid(),locked_at=now() WHERE id=j.id RETURNING * INTO j;
 UPDATE public.photos SET download_attempts=download_attempts+1 WHERE id=j.photo_id;
 SELECT jsonb_build_object('job_id',j.id,'batch_id',j.batch_id,'photo_id',p.id,'file_id',p.telegram_file_id,'property_code',b.detected_property_code,'sequence_number',p.sequence_number,'attempts',j.attempts,'lease_token',j.lease_token) INTO result FROM public.photos p JOIN public.photo_batches b ON b.id=p.batch_id WHERE p.id=j.photo_id;
 RETURN result;
END $$;
CREATE FUNCTION public.complete_download_job(p_job_id uuid,p_lease_token uuid,p_original_path text,p_sha256 text,p_size bigint,p_width integer,p_height integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; p public.photos; b public.photo_batches; prefix text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 SELECT * INTO p FROM public.photos WHERE id=j.photo_id FOR UPDATE;
 prefix:=b.detected_property_code||'/'||b.id::text||'/original/'||p.sequence_number::text;
 IF j.job_type<>'download' OR p.batch_id IS DISTINCT FROM b.id OR b.status<>'received' OR b.intake_finalized_at IS NULL OR p_original_path IS NULL OR p_sha256 IS NULL OR p.original_path IS NOT NULL OR p_original_path NOT IN (prefix||'.jpg',prefix||'.png',prefix||'.webp',prefix||'.gif') OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR p_size>20971520 OR p_width IS NULL OR p_width<=0 OR p_width>50000 OR p_height IS NULL OR p_height<=0 OR p_height>50000 THEN RAISE EXCEPTION 'invalid metadata'; END IF;
 UPDATE public.photos SET status='downloaded',original_path=p_original_path,original_sha256=p_sha256,file_size_bytes=p_size,width=p_width,height=p_height,last_error=NULL WHERE id=p.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL,last_error=NULL WHERE id=j.id;
 IF (SELECT count(*) FROM public.photos WHERE batch_id=b.id)=b.expected_photo_count AND NOT EXISTS(SELECT 1 FROM public.photos WHERE batch_id=b.id AND status<>'downloaded') THEN
  UPDATE public.photo_batches SET status='downloaded' WHERE id=b.id;
  UPDATE public.properties SET current_stage='downloaded' WHERE id=b.property_id;
  INSERT INTO public.processing_jobs(batch_id,job_type) VALUES(b.id,'verify') ON CONFLICT DO NOTHING;
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.close_due_batches(integer),public.claim_download_job(uuid),public.complete_download_job(uuid,uuid,text,text,bigint,integer,integer),public.fail_download_job(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.close_due_batches(integer),public.claim_download_job(uuid),public.complete_download_job(uuid,uuid,text,text,bigint,integer,integer),public.fail_download_job(uuid,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.ingest_telegram_update(p_update jsonb) RETURNS jsonb

LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$

DECLARE

 m jsonb:=p_update->'message'; msg public.telegram_messages; b public.photo_batches; broker public.brokers;

 uid bigint:=(p_update->>'update_id')::bigint; chat bigint:=(m->'chat'->>'id')::bigint;

 sender bigint:=(m->'from'->>'id')::bigint; topic bigint:=coalesce((m->>'message_thread_id')::bigint,0);

 txt text:=coalesce(m->>'caption',m->>'text',''); code text; codes text[]; f jsonb; pid uuid;

 sent timestamptz:=to_timestamp((m->>'date')::double precision); ambiguous boolean:=false; late_album boolean:=false; n int;

BEGIN

 IF m IS NULL OR uid IS NULL OR chat IS NULL OR sender IS NULL THEN RAISE EXCEPTION 'invalid update'; END IF;

 PERFORM pg_advisory_xact_lock(hashtextextended(chat::text||':'||sender::text||':'||topic::text,0));

 IF EXISTS(SELECT 1 FROM public.telegram_messages WHERE telegram_update_id=uid) THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;

 SELECT * INTO broker FROM public.brokers WHERE telegram_user_id=sender;
 SELECT EXISTS(SELECT 1 FROM public.photo_batches WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic AND media_group_id=m->>'media_group_id' AND intake_finalized_at IS NOT NULL) INTO late_album;

 SELECT array_agg(DISTINCT upper(x[1])) INTO codes FROM regexp_matches(txt,'\m(?:im[oó]vel|c[oó]digo|ref(?:er[eê]ncia)?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,39})(?![A-Za-z0-9_-])','gi') x WHERE x[1] ~ '[0-9]';

 IF codes IS NULL AND trim(txt) ~ '^[0-9]{1,20}$' THEN codes:=ARRAY[trim(txt)]; END IF;

 ambiguous:=late_album OR coalesce(cardinality(codes)>1,false); IF cardinality(codes)=1 THEN code:=codes[1]; END IF;

 SELECT value INTO f FROM jsonb_array_elements(coalesce(m->'photo','[]')) ORDER BY ((value->>'width')::bigint*(value->>'height')::bigint) DESC LIMIT 1;

 IF f IS NULL AND m->'document'->>'mime_type' LIKE 'image/%' THEN f:=m->'document'; END IF;

 INSERT INTO public.telegram_messages(telegram_update_id,telegram_message_id,telegram_chat_id,broker_id,media_group_id,message_text,detected_property_code,has_photo,sent_at,raw_payload)

 VALUES(uid,(m->>'message_id')::bigint,chat,broker.id,m->>'media_group_id',txt,code,f IS NOT NULL,sent,p_update) RETURNING * INTO msg;

 -- Pure commands/service messages are audited, without empty batches.

 IF f IS NULL AND code IS NULL AND NOT ambiguous THEN UPDATE public.telegram_messages SET processed=true WHERE id=msg.id; RETURN jsonb_build_object('ok',true,'duplicate',false); END IF;

 SELECT * INTO b FROM public.photo_batches WHERE intake_finalized_at IS NULL AND NOT late_album AND telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND ((m->>'media_group_id' IS NOT NULL AND media_group_id=m->>'media_group_id') OR (m->>'media_group_id' IS NULL AND closed_at IS NULL AND media_group_id IS NULL))

 AND status IN ('received','pending_identification')

 AND sent >= coalesce((SELECT min(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)-interval '5 seconds'

 AND sent <= coalesce((SELECT max(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)

   +make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL AND code IS NOT NULL AND b.detected_property_code IS NOT NULL AND b.detected_property_code<>code THEN

 IF b.media_group_id IS NOT NULL THEN ambiguous:=true; ELSE UPDATE public.photo_batches SET closed_at=now() WHERE id=b.id; b:=NULL; END IF;

 END IF;

 IF b.id IS NULL AND m->>'media_group_id' IS NOT NULL AND NOT ambiguous THEN

 -- A text code immediately before an album supplies context only while its empty batch is open.

 SELECT * INTO b FROM public.photo_batches WHERE intake_finalized_at IS NULL AND NOT late_album AND telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND closed_at IS NULL AND media_group_id IS NULL AND expected_photo_count=0 AND detected_property_code IS NOT NULL AND (code IS NULL OR detected_property_code=code)

 AND sent BETWEEN (SELECT min(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id) AND (SELECT max(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id)+make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL THEN UPDATE public.photo_batches SET media_group_id=m->>'media_group_id' WHERE id=b.id; END IF;

 END IF;

 IF m->>'media_group_id' IS NOT NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND media_group_id IS NULL AND expected_photo_count=0 AND closed_at IS NULL AND id IS DISTINCT FROM b.id;

 END IF;

 IF b.id IS NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic AND closed_at IS NULL AND (code IS NOT NULL AND detected_property_code IS DISTINCT FROM code);

 INSERT INTO public.photo_batches(telegram_chat_id,telegram_user_id,telegram_topic_id,media_group_id,broker_id,detected_property_code,status)

 VALUES(chat,sender,topic,m->>'media_group_id',broker.id,code,CASE WHEN coalesce(broker.is_active,false) AND NOT ambiguous THEN 'received'::public.batch_status ELSE 'pending_identification'::public.batch_status END) RETURNING * INTO b;

 ELSIF b.detected_property_code IS NULL AND code IS NOT NULL AND NOT ambiguous THEN UPDATE public.photo_batches SET detected_property_code=code WHERE id=b.id;

 END IF;

 IF ambiguous OR NOT coalesce(broker.is_active,false) THEN

 UPDATE public.photo_batches SET status='pending_identification' WHERE id=b.id;

 INSERT INTO public.batch_exceptions(batch_id,exception_type,message)

 SELECT b.id,CASE WHEN ambiguous THEN 'ambiguous_batch'::public.exception_type ELSE 'missing_property_code'::public.exception_type END,

 CASE WHEN late_album THEN 'Album already finalized; late photos require manual review' WHEN ambiguous THEN 'Mais de um código no lote; identificação manual necessária' ELSE 'remetente não cadastrado ou inativo' END

 WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open');

 END IF;

 UPDATE public.telegram_messages SET batch_id=b.id,processed=true WHERE id=msg.id;

 IF f IS NOT NULL THEN

 SELECT coalesce(max(sequence_number),0)+1 INTO n FROM public.photos WHERE batch_id=b.id;

 INSERT INTO public.photos(batch_id,telegram_message_id,telegram_file_id,telegram_file_unique_id,sequence_number,display_order)

 VALUES(b.id,msg.id,f->>'file_id',f->>'file_unique_id',n,n) ON CONFLICT(batch_id,telegram_file_unique_id) DO NOTHING RETURNING id INTO pid;

 -- Shift to a disjoint positive range before ordering by Telegram message ID.

 UPDATE public.photos SET sequence_number=sequence_number+n+1 WHERE batch_id=b.id;

 WITH ranked AS (SELECT p.id,row_number() OVER(ORDER BY t.telegram_message_id,p.id)::int r FROM public.photos p JOIN public.telegram_messages t ON t.id=p.telegram_message_id WHERE p.batch_id=b.id)

 UPDATE public.photos p SET sequence_number=r.r,display_order=r.r FROM ranked r WHERE p.id=r.id;

 UPDATE public.photo_batches SET expected_photo_count=(SELECT count(*) FROM public.photos WHERE batch_id=b.id) WHERE id=b.id;

 END IF;

 RETURN jsonb_build_object('ok',true,'duplicate',false,'batch_id',b.id,'photo_id',pid);

END $$;

REVOKE ALL ON FUNCTION public.ingest_telegram_update(jsonb) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_telegram_update(jsonb) TO service_role;


-- Phase 2: decoded integrity and immutable original ZIP packages.

ALTER TABLE photos ADD COLUMN integrity_verified_at timestamptz, ADD COLUMN duplicate_of_photo_id uuid REFERENCES photos(id);
ALTER TABLE photo_batches ADD COLUMN integrity_verified_at timestamptz, ADD COLUMN received_photo_count integer, ADD COLUMN original_zip_sha256 text, ADD COLUMN original_zip_size_bytes bigint, ADD COLUMN original_zip_manifest jsonb;
CREATE UNIQUE INDEX jobs_original_package_once ON processing_jobs(batch_id) WHERE job_type='package';
CREATE FUNCTION public.claim_preparation_job(p_job_type text,p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 IF p_job_type IS NULL OR p_job_type NOT IN ('verify','package') THEN RAISE EXCEPTION 'invalid type'; END IF;
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type IN ('verify','package') AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
 PERFORM public.fail_preparation_job(j.id,j.lease_token,'lease_expired'); END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type=p_job_type AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND (p_job_id IS NULL OR q.id=p_job_id) AND ((p_job_type='verify' AND b.status='downloaded') OR (p_job_type='package' AND b.status='awaiting_edit' AND b.integrity_verified_at IS NOT NULL)) AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') ORDER BY q.created_at LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,locked_at=now(),lease_token=gen_random_uuid() WHERE id=j.id RETURNING * INTO j;
 SELECT jsonb_build_object('job_id',j.id,'lease_token',j.lease_token,'batch_id',b.id,'property_code',b.detected_property_code,'expected_photo_count',b.expected_photo_count,'received_photo_count',coalesce(b.received_photo_count,b.expected_photo_count),'photos',(SELECT jsonb_agg(to_jsonb(p) ORDER BY sequence_number) FROM public.photos p WHERE p.batch_id=b.id)) INTO result FROM public.photo_batches b WHERE id=j.batch_id;
 RETURN result;
END $$;
CREATE FUNCTION public.complete_integrity_job(p_job_id uuid,p_lease_token uuid,p_report jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; b public.photo_batches; r jsonb; photo public.photos; bad integer:=0; n integer;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type IS DISTINCT FROM 'verify' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 IF b.status<>'downloaded' OR jsonb_typeof(p_report) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid state'; END IF;
 SELECT count(*) INTO n FROM public.photos WHERE batch_id=b.id;
 IF n=0 OR jsonb_array_length(p_report)<>n OR n<>coalesce(b.received_photo_count,b.expected_photo_count) OR (SELECT count(DISTINCT x->>'photo_id') FROM jsonb_array_elements(p_report) x)<>n THEN RAISE EXCEPTION 'photo set mismatch'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_report) LOOP
 SELECT * INTO photo FROM public.photos WHERE id=(r->>'photo_id')::uuid AND batch_id=b.id FOR UPDATE;
 IF photo.id IS NULL OR photo.original_path IS DISTINCT FROM r->>'original_path' OR r->>'valid' NOT IN ('true','false') OR r->>'valid' IS NULL THEN RAISE EXCEPTION 'stale report'; END IF;
 IF r->>'valid'='false' OR r->>'sha256' IS NULL OR r->>'sha256' !~ '^[0-9a-f]{64}$' OR coalesce((r->>'size')::bigint,0)<=0 OR (r->>'size')::bigint>20971520 OR coalesce((r->>'width')::bigint,0)*coalesce((r->>'height')::bigint,0)>12000000 OR r->>'sha256' IS DISTINCT FROM photo.original_sha256 OR (r->>'size')::bigint IS DISTINCT FROM photo.file_size_bytes OR coalesce((r->>'width')::integer,0)<=0 OR coalesce((r->>'height')::integer,0)<=0 THEN
 bad:=bad+1; UPDATE public.photos SET status='corrupted',last_error='integrity_failed',integrity_verified_at=NULL WHERE id=photo.id;
 ELSE UPDATE public.photos SET width=(r->>'width')::integer,height=(r->>'height')::integer,integrity_verified_at=now() WHERE id=photo.id; END IF;
 END LOOP;
 IF bad>0 THEN
 UPDATE public.processing_jobs SET status='queued',lease_token=NULL,locked_at=NULL,last_error='integrity_failed',run_after=now()+interval '2 minutes' WHERE id=j.id;
 IF EXISTS(SELECT 1 FROM public.photos p LEFT JOIN public.processing_jobs d ON d.photo_id=p.id AND d.job_type='download' WHERE p.batch_id=b.id AND p.status='corrupted' AND (d.id IS NULL OR d.attempts>=d.max_attempts)) THEN
 UPDATE public.photo_batches SET status='failed',integrity_verified_at=NULL WHERE id=b.id;
 UPDATE public.processing_jobs SET status='failed' WHERE id=j.id;
 INSERT INTO public.batch_exceptions(batch_id,exception_type,message) VALUES(b.id,'unrecoverable_photo','Integrity retries exhausted; originals preserved');
 ELSE
 UPDATE public.processing_jobs d SET status='queued',run_after=now()+make_interval(mins=>power(2,least(d.attempts,10))::int),lease_token=NULL,locked_at=NULL,last_error='integrity_failed' FROM public.photos p WHERE d.photo_id=p.id AND d.job_type='download' AND p.batch_id=b.id AND p.status='corrupted';
 UPDATE public.photo_batches SET status='received',integrity_verified_at=NULL WHERE id=b.id;
 END IF;
 RETURN jsonb_build_object('ok',true,'valid',false,'total',n,'corrupted',(SELECT coalesce(jsonb_agg(id),'[]'::jsonb) FROM public.photos WHERE batch_id=b.id AND status='corrupted'));
 END IF;
 UPDATE public.photos p SET duplicate_of_photo_id=(SELECT k.id FROM public.photos k WHERE k.batch_id=p.batch_id AND k.original_sha256=p.original_sha256 AND k.sequence_number<p.sequence_number ORDER BY k.sequence_number LIMIT 1) WHERE p.batch_id=b.id;
 UPDATE public.photo_batches SET received_photo_count=coalesce(received_photo_count,expected_photo_count),expected_photo_count=(SELECT count(*) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL),integrity_verified_at=now(),status='awaiting_edit' WHERE id=b.id;
 UPDATE public.properties SET current_stage='awaiting_edit' WHERE id=b.property_id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL WHERE id=j.id;
 INSERT INTO public.processing_jobs(batch_id,job_type,max_attempts) VALUES(b.id,'package',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) ON CONFLICT DO NOTHING;
 RETURN jsonb_build_object('ok',true,'valid',true,'total',n,'unique',(SELECT count(*) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL),'duplicates',(SELECT coalesce(jsonb_agg(id),'[]'::jsonb) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NOT NULL),'corrupted','[]'::jsonb);
END $$;
CREATE FUNCTION public.complete_package_job(p_job_id uuid,p_lease_token uuid,p_path text,p_sha256 text,p_size bigint,p_manifest jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; b public.photo_batches;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type IS DISTINCT FROM 'package' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 IF b.status<>'awaiting_edit' OR b.integrity_verified_at IS NULL OR p_path IS DISTINCT FROM b.detected_property_code||'/'||b.id::text||'/original.zip' OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid package'; END IF;
 IF jsonb_array_length(p_manifest)<>b.expected_photo_count OR (SELECT count(DISTINCT x->>'photo_id') FROM jsonb_array_elements(p_manifest) x)<>b.expected_photo_count OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_manifest) x LEFT JOIN public.photos p ON p.id=(x->>'photo_id')::uuid AND p.batch_id=b.id AND p.duplicate_of_photo_id IS NULL WHERE p.id IS NULL OR p.integrity_verified_at IS NULL OR x->>'sha256' IS DISTINCT FROM p.original_sha256 OR (x->>'size')::bigint IS DISTINCT FROM p.file_size_bytes) THEN RAISE EXCEPTION 'manifest mismatch'; END IF;
 IF EXISTS(
 SELECT 1 FROM jsonb_array_elements(p_manifest) WITH ORDINALITY r(x,ord)
 JOIN (SELECT id,row_number() OVER(ORDER BY sequence_number) ord,original_path FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL) p ON p.id=(r.x->>'photo_id')::uuid
 WHERE r.ord<>p.ord OR r.x->>'name' IS DISTINCT FROM lpad(p.ord::text,3,'0')||'.'||substring(p.original_path from '\.([a-z]+)$')
 ) THEN RAISE EXCEPTION 'manifest ordering mismatch'; END IF;
 IF b.original_zip_path IS NOT NULL AND (b.original_zip_path IS DISTINCT FROM p_path OR b.original_zip_sha256 IS DISTINCT FROM p_sha256) THEN RAISE EXCEPTION 'immutable package'; END IF;
 UPDATE public.photo_batches SET original_zip_path=p_path,original_zip_sha256=p_sha256,original_zip_size_bytes=p_size,original_zip_manifest=p_manifest WHERE id=b.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL WHERE id=j.id;
 RETURN jsonb_build_object('ok',true);
END $$;
CREATE FUNCTION public.fail_preparation_job(p_job_id uuid,p_lease_token uuid,p_error_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type NOT IN ('verify','package') OR j.lease_token IS DISTINCT FROM p_lease_token THEN RAISE EXCEPTION 'stale lease'; END IF;
 UPDATE public.processing_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,run_after=now()+make_interval(mins=>power(2,least(attempts,10))::int),lease_token=NULL,locked_at=NULL,last_error='preparation_failed' WHERE id=j.id;
 IF j.attempts>=j.max_attempts THEN UPDATE public.photo_batches SET status='failed' WHERE id=j.batch_id; INSERT INTO public.batch_exceptions(batch_id,exception_type,message) VALUES(j.batch_id,'count_mismatch','Preparation failed; originals preserved'); END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.claim_preparation_job(text,uuid),public.complete_integrity_job(uuid,uuid,jsonb),public.complete_package_job(uuid,uuid,text,text,bigint,jsonb),public.fail_preparation_job(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_preparation_job(text,uuid),public.complete_integrity_job(uuid,uuid,jsonb),public.complete_package_job(uuid,uuid,text,text,bigint,jsonb),public.fail_preparation_job(uuid,uuid,text) TO service_role;


CREATE OR REPLACE FUNCTION public.claim_download_job(p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type='download' AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.fail_download_job(j.id,j.lease_token,'lease_expired');
 END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type='download' AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND b.intake_finalized_at IS NOT NULL AND b.status='received' AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') AND (p_job_id IS NULL OR q.id=p_job_id) ORDER BY q.created_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,lease_token=gen_random_uuid(),locked_at=now() WHERE id=j.id RETURNING * INTO j;
 UPDATE public.photos SET download_attempts=download_attempts+1 WHERE id=j.photo_id;
 SELECT jsonb_build_object('job_id',j.id,'batch_id',j.batch_id,'photo_id',p.id,'file_id',p.telegram_file_id,'property_code',b.detected_property_code,'sequence_number',p.sequence_number,'repair',(p.status='corrupted' OR p.original_path IS NOT NULL),'attempts',j.attempts,'lease_token',j.lease_token) INTO result FROM public.photos p JOIN public.photo_batches b ON b.id=p.batch_id WHERE p.id=j.photo_id;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.complete_download_job(p_job_id uuid,p_lease_token uuid,p_original_path text,p_sha256 text,p_size bigint,p_width integer,p_height integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; p public.photos; b public.photo_batches; prefix text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 SELECT * INTO p FROM public.photos WHERE id=j.photo_id FOR UPDATE;
 prefix:=b.detected_property_code||'/'||b.id::text||'/original/'||p.sequence_number::text;
 IF p.status='corrupted' THEN prefix:=prefix||'_r'||j.attempts::text; END IF;
 IF j.job_type<>'download' OR p.batch_id IS DISTINCT FROM b.id OR b.status<>'received' OR b.intake_finalized_at IS NULL OR p_original_path IS NULL OR p_sha256 IS NULL OR (p.original_path IS NOT NULL AND p.status<>'corrupted') OR p_original_path NOT IN (prefix||'.jpg',prefix||'.png',prefix||'.webp',prefix||'.gif') OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR p_size>20971520 OR p_width IS NULL OR p_width<=0 OR p_width>50000 OR p_height IS NULL OR p_height<=0 OR p_height>50000 THEN RAISE EXCEPTION 'invalid metadata'; END IF;
 UPDATE public.photos SET status='downloaded',integrity_verified_at=NULL,original_path=p_original_path,original_sha256=p_sha256,file_size_bytes=p_size,width=p_width,height=p_height,last_error=NULL WHERE id=p.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL,last_error=NULL WHERE id=j.id;
 IF (SELECT count(*) FROM public.photos WHERE batch_id=b.id)=b.expected_photo_count AND NOT EXISTS(SELECT 1 FROM public.photos WHERE batch_id=b.id AND status<>'downloaded') THEN
  UPDATE public.photo_batches SET status='downloaded' WHERE id=b.id;
  UPDATE public.properties SET current_stage='downloaded' WHERE id=b.property_id;
  INSERT INTO public.processing_jobs(batch_id,job_type,max_attempts) VALUES(b.id,'verify',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) ON CONFLICT (batch_id) WHERE job_type='verify' DO UPDATE SET status='queued',run_after=now(),lease_token=NULL,locked_at=NULL,max_attempts=greatest(public.processing_jobs.attempts+1,1+(SELECT max_retries FROM public.app_settings WHERE singleton=1));
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
UPDATE public.processing_jobs SET max_attempts=greatest(attempts+CASE WHEN status='queued' THEN 1 ELSE 0 END,1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) WHERE job_type='verify';

BEGIN;
REVOKE INSERT,UPDATE,DELETE ON public.editing_standards FROM authenticated,anon;
-- A reviewed revision must change even for two updates in the same transaction.
CREATE FUNCTION public.touch_editing_standard_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
 RETURN NEW;
END $$;
DROP TRIGGER trg_editing_standards_updated_at ON public.editing_standards;
CREATE TRIGGER trg_editing_standards_updated_at BEFORE UPDATE ON public.editing_standards
FOR EACH ROW EXECUTE FUNCTION public.touch_editing_standard_revision();
REVOKE ALL ON FUNCTION public.touch_editing_standard_revision() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.save_editing_standard(p_standard_id uuid,p_name text,p_prompt text,p_remove_clutter boolean,p_fix_lighting boolean,p_fix_colors boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result public.editing_standards;
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120 OR p_prompt IS NULL OR length(trim(p_prompt)) NOT BETWEEN 20 AND 12000 OR p_remove_clutter IS NULL OR p_fix_lighting IS NULL OR p_fix_colors IS NULL THEN RAISE EXCEPTION 'invalid standard'; END IF;
 PERFORM pg_advisory_xact_lock(870021684);
 IF p_standard_id IS NULL THEN
 INSERT INTO public.editing_standards(name,prompt,remove_clutter,fix_lighting,fix_colors,ai_model)
 VALUES(trim(p_name),trim(p_prompt),p_remove_clutter,p_fix_lighting,p_fix_colors,'disabled') RETURNING * INTO result;
 ELSE
 SELECT * INTO result FROM public.editing_standards WHERE id=p_standard_id FOR UPDATE;
 IF result.id IS NULL THEN RAISE EXCEPTION 'standard not found'; END IF;
 IF result.is_active OR result.approved_at IS NOT NULL THEN RAISE EXCEPTION 'Approved versions are immutable; create a new version'; END IF;
 UPDATE public.editing_standards SET name=trim(p_name),prompt=trim(p_prompt),remove_clutter=p_remove_clutter,fix_lighting=p_fix_lighting,fix_colors=p_fix_colors,ai_model='disabled' WHERE id=p_standard_id RETURNING * INTO result;
 END IF;
 RETURN to_jsonb(result);
END $$;
CREATE FUNCTION public.activate_editing_standard(standard_id uuid, expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result public.editing_standards;
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(870021684);
 SELECT * INTO result FROM public.editing_standards WHERE id=standard_id FOR UPDATE;
 IF result.id IS NULL THEN RAISE EXCEPTION 'standard not found'; END IF;
 IF expected_updated_at IS NULL OR expected_updated_at IS DISTINCT FROM result.updated_at THEN
  RAISE EXCEPTION 'O padrão foi alterado. Recarregue e revise novamente.' USING ERRCODE='40001';
 END IF;
 IF result.name IS NULL OR length(trim(result.name)) NOT BETWEEN 1 AND 120 OR result.prompt IS NULL OR length(trim(result.prompt)) NOT BETWEEN 20 AND 12000 THEN RAISE EXCEPTION 'invalid standard'; END IF;
 UPDATE public.editing_standards SET is_active=false WHERE is_active AND id<>standard_id;
 UPDATE public.editing_standards SET is_active=true,approved_by=coalesce(approved_by,auth.uid()),approved_at=coalesce(approved_at,now()) WHERE id=standard_id RETURNING * INTO result;
 RETURN to_jsonb(result);
END $$;
REVOKE ALL ON FUNCTION public.save_editing_standard(uuid,text,text,boolean,boolean,boolean),public.activate_editing_standard(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_editing_standard(uuid,text,text,boolean,boolean,boolean),public.activate_editing_standard(uuid,timestamptz) TO authenticated;
COMMIT;

-- Read-only dashboard. Authorization and every underlying SELECT retain RLS.
CREATE OR REPLACE FUNCTION public.get_dashboard_counts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'total_batches',(SELECT count(*) FROM public.photo_batches),
  'by_status',(SELECT jsonb_object_agg(s.status::text,(SELECT count(*) FROM public.photo_batches b WHERE b.status=s.status)) FROM unnest(enum_range(NULL::public.batch_status)) AS s(status)),
  'open_exceptions',(SELECT count(*) FROM public.batch_exceptions WHERE status='open')
 );
END $$;
REVOKE ALL ON FUNCTION public.get_dashboard_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_counts() TO authenticated;

-- Supabase supplies this publication; lightweight local fixtures need not create it.
DO $$ DECLARE table_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
  FOREACH table_name IN ARRAY ARRAY['photo_batches','photos','batch_exceptions','stage_history'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=table_name) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',table_name);
   END IF;
  END LOOP;
 END IF;
END $$;

COMMIT;
