-- ============================================================================
-- Migration 0001: Initial Schema for SANDY PHOTO SHARE
-- Tables: profiles, events, event_members, gallery_settings,
--         upload_batches, photos, download_logs, audit_logs, zip_jobs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared trigger helper for automatic updated_at maintenance
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  studio_name text,
  phone text,
  avatar_url text,
  default_expiry_days integer NOT NULL DEFAULT 90
    CHECK (default_expiry_days >= 1 AND default_expiry_days <= 3650),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX profiles_email_lower_idx ON public.profiles (lower(email));

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision a profile whenever a Supabase auth user registers
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, studio_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'studio_name', '')), '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        studio_name = COALESCE(EXCLUDED.studio_name, public.profiles.studio_name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for any users who registered before migrations were applied
INSERT INTO public.profiles (id, email, full_name, studio_name)
SELECT
  u.id,
  COALESCE(u.email, ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'studio_name', '')), '')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. events
-- ----------------------------------------------------------------------------
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photographer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  bride_name text NOT NULL CHECK (char_length(trim(bride_name)) BETWEEN 1 AND 120),
  groom_name text NOT NULL CHECK (char_length(trim(groom_name)) BETWEEN 1 AND 120),
  event_date date,
  venue text,
  cover_image_path text,
  description text,
  share_token text NOT NULL UNIQUE CHECK (char_length(share_token) >= 24),
  token_version integer NOT NULL DEFAULT 1 CHECK (token_version >= 1),
  pin_hash text,
  is_pin_enabled boolean NOT NULL DEFAULT false,
  visibility text NOT NULL DEFAULT 'link_only'
    CHECK (visibility IN ('private', 'link_only', 'public')),
  guest_access_enabled boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('draft', 'active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_photographer_status_idx
  ON public.events (photographer_id, status, created_at DESC);
CREATE INDEX events_expires_at_idx
  ON public.events (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. event_members (optional co-photographer / team membership)
-- ----------------------------------------------------------------------------
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'editor'
    CHECK (role IN ('owner', 'editor', 'viewer')),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX event_members_user_idx ON public.event_members (user_id, event_id);

-- ----------------------------------------------------------------------------
-- 4. gallery_settings
-- ----------------------------------------------------------------------------
CREATE TABLE public.gallery_settings (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  allow_original_download boolean NOT NULL DEFAULT true,
  allow_preview_download boolean NOT NULL DEFAULT true,
  allow_batch_download boolean NOT NULL DEFAULT true,
  allow_whatsapp_share boolean NOT NULL DEFAULT true,
  show_cover_banner boolean NOT NULL DEFAULT true,
  watermark_enabled boolean NOT NULL DEFAULT false,
  sort_order text NOT NULL DEFAULT 'uploaded_desc'
    CHECK (sort_order IN ('taken_desc', 'taken_asc', 'uploaded_desc', 'uploaded_asc')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER gallery_settings_set_updated_at
  BEFORE UPDATE ON public.gallery_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision default gallery_settings for every new event
CREATE OR REPLACE FUNCTION public.handle_new_event_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.gallery_settings (event_id)
  VALUES (NEW.id)
  ON CONFLICT (event_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER events_create_default_settings
  AFTER INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_event_settings();

-- ----------------------------------------------------------------------------
-- 5. upload_batches
-- ----------------------------------------------------------------------------
CREATE TABLE public.upload_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_files integer NOT NULL DEFAULT 0 CHECK (total_files >= 0),
  completed_files integer NOT NULL DEFAULT 0 CHECK (completed_files >= 0),
  failed_files integer NOT NULL DEFAULT 0 CHECK (failed_files >= 0),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'partial', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX upload_batches_event_idx
  ON public.upload_batches (event_id, created_at DESC);

CREATE TRIGGER upload_batches_set_updated_at
  BEFORE UPDATE ON public.upload_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. photos
-- ----------------------------------------------------------------------------
CREATE TABLE public.photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  batch_id uuid REFERENCES public.upload_batches(id) ON DELETE SET NULL,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes >= 0),
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  sha256_hash text,
  storage_original_path text NOT NULL,
  storage_preview_path text,
  storage_thumb_path text,
  is_raw_archive boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'uploading', 'uploaded', 'processing', 'ready', 'failed', 'cancelled')),
  error_message text,
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  taken_at timestamptz,
  sort_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Cursor pagination & status lookup indexes
CREATE INDEX photos_event_ready_cursor_idx
  ON public.photos (event_id, status, created_at DESC, id DESC);
CREATE INDEX photos_batch_idx
  ON public.photos (batch_id)
  WHERE batch_id IS NOT NULL;
-- Duplicate SHA-256 prevention per event (ignores cancelled records)
CREATE UNIQUE INDEX photos_event_sha256_unique_idx
  ON public.photos (event_id, sha256_hash)
  WHERE sha256_hash IS NOT NULL AND status <> 'cancelled';

CREATE TRIGGER photos_set_updated_at
  BEFORE UPDATE ON public.photos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. download_logs
-- ----------------------------------------------------------------------------
CREATE TABLE public.download_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  photo_id uuid REFERENCES public.photos(id) ON DELETE SET NULL,
  download_type text NOT NULL
    CHECK (download_type IN ('single_original', 'single_preview', 'batch_zip')),
  actor_type text NOT NULL CHECK (actor_type IN ('guest', 'photographer')),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ip_hash text,
  user_agent text,
  bytes_served bigint NOT NULL DEFAULT 0 CHECK (bytes_served >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX download_logs_event_created_idx
  ON public.download_logs (event_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_event_created_idx
  ON public.audit_logs (event_id, created_at DESC);
CREATE INDEX audit_logs_actor_created_idx
  ON public.audit_logs (actor_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. zip_jobs (batched streaming ZIP downloads with temporary URLs & expiry)
-- ----------------------------------------------------------------------------
CREATE TABLE public.zip_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  requested_by_type text NOT NULL CHECK (requested_by_type IN ('guest', 'photographer')),
  requested_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  photo_ids uuid[] NOT NULL,
  variant text NOT NULL DEFAULT 'original' CHECK (variant IN ('original', 'preview')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'ready', 'failed', 'expired')),
  total_files integer NOT NULL DEFAULT 0 CHECK (total_files >= 0),
  processed_files integer NOT NULL DEFAULT 0 CHECK (processed_files >= 0),
  storage_zip_path text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  error_message text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX zip_jobs_event_status_idx
  ON public.zip_jobs (event_id, status, expires_at);

CREATE TRIGGER zip_jobs_set_updated_at
  BEFORE UPDATE ON public.zip_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
