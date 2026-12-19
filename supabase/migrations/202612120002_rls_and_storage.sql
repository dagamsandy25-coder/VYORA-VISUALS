-- ============================================================================
-- Migration 0002: Row Level Security (RLS) & Private Storage Buckets
-- Security principle: Default-deny everywhere. Guest gallery access is mediated
-- exclusively by server-side route handlers verifying share_token + PIN cookies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Authorization helper functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_event_owner(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.events e
    WHERE e.id = p_event_id
      AND e.photographer_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_event_role(p_event_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_event_owner(p_event_id)
    OR EXISTS (
      SELECT 1
      FROM public.event_members em
      WHERE em.event_id = p_event_id
        AND em.user_id = auth.uid()
        AND em.role = ANY(p_roles)
    );
$$;

-- ----------------------------------------------------------------------------
-- Enable RLS on all tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zip_jobs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. profiles policies
-- ----------------------------------------------------------------------------
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. events policies
-- ----------------------------------------------------------------------------
CREATE POLICY events_select_member ON public.events
  FOR SELECT TO authenticated
  USING (public.has_event_role(id, ARRAY['owner', 'editor', 'viewer']));

CREATE POLICY events_insert_owner ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (photographer_id = auth.uid());

CREATE POLICY events_update_owner_or_editor ON public.events
  FOR UPDATE TO authenticated
  USING (public.has_event_role(id, ARRAY['owner', 'editor']))
  WITH CHECK (public.has_event_role(id, ARRAY['owner', 'editor']));

CREATE POLICY events_delete_owner ON public.events
  FOR DELETE TO authenticated
  USING (public.is_event_owner(id));

-- ----------------------------------------------------------------------------
-- 3. event_members policies
-- ----------------------------------------------------------------------------
CREATE POLICY event_members_select ON public.event_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_event_owner(event_id));

CREATE POLICY event_members_insert_owner ON public.event_members
  FOR INSERT TO authenticated
  WITH CHECK (public.is_event_owner(event_id));

CREATE POLICY event_members_update_owner ON public.event_members
  FOR UPDATE TO authenticated
  USING (public.is_event_owner(event_id))
  WITH CHECK (public.is_event_owner(event_id));

CREATE POLICY event_members_delete_owner ON public.event_members
  FOR DELETE TO authenticated
  USING (public.is_event_owner(event_id));

-- ----------------------------------------------------------------------------
-- 4. gallery_settings policies
-- ----------------------------------------------------------------------------
CREATE POLICY gallery_settings_select ON public.gallery_settings
  FOR SELECT TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

CREATE POLICY gallery_settings_upsert ON public.gallery_settings
  FOR ALL TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor']))
  WITH CHECK (public.has_event_role(event_id, ARRAY['owner', 'editor']));

-- ----------------------------------------------------------------------------
-- 5. upload_batches policies
-- ----------------------------------------------------------------------------
CREATE POLICY upload_batches_select ON public.upload_batches
  FOR SELECT TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

CREATE POLICY upload_batches_write ON public.upload_batches
  FOR ALL TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor']))
  WITH CHECK (
    public.has_event_role(event_id, ARRAY['owner', 'editor'])
    AND created_by = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 6. photos policies
-- ----------------------------------------------------------------------------
CREATE POLICY photos_select ON public.photos
  FOR SELECT TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

CREATE POLICY photos_insert ON public.photos
  FOR INSERT TO authenticated
  WITH CHECK (public.has_event_role(event_id, ARRAY['owner', 'editor']));

CREATE POLICY photos_update ON public.photos
  FOR UPDATE TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor']))
  WITH CHECK (public.has_event_role(event_id, ARRAY['owner', 'editor']));

CREATE POLICY photos_delete ON public.photos
  FOR DELETE TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor']));

-- ----------------------------------------------------------------------------
-- 7. download_logs policies
-- ----------------------------------------------------------------------------
CREATE POLICY download_logs_select ON public.download_logs
  FOR SELECT TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

CREATE POLICY download_logs_insert_auth ON public.download_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

-- ----------------------------------------------------------------------------
-- 8. audit_logs policies
-- ----------------------------------------------------------------------------
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR (event_id IS NOT NULL AND public.is_event_owner(event_id))
  );

CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 9. zip_jobs policies
-- ----------------------------------------------------------------------------
CREATE POLICY zip_jobs_select ON public.zip_jobs
  FOR SELECT TO authenticated
  USING (public.has_event_role(event_id, ARRAY['owner', 'editor', 'viewer']));

-- ----------------------------------------------------------------------------
-- Private Storage Buckets (NEVER public)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'event-originals',
    'event-originals',
    false,
    104857600,
    ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/octet-stream',
      'image/x-canon-cr2',
      'image/x-nikon-nef',
      'image/x-sony-arw',
      'image/x-adobe-dng'
    ]
  ),
  (
    'event-previews',
    'event-previews',
    false,
    20971520,
    ARRAY['image/webp', 'image/jpeg']
  ),
  (
    'event-covers',
    'event-covers',
    false,
    20971520,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'event-archives',
    'event-archives',
    false,
    524288000,
    ARRAY['application/zip']
  )
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies for authenticated event owners/editors
-- Object path convention: <event_id>/<filename>
CREATE POLICY storage_event_objects_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('event-originals', 'event-previews', 'event-covers', 'event-archives')
    AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    AND public.has_event_role(split_part(name, '/', 1)::uuid, ARRAY['owner', 'editor', 'viewer'])
  );

CREATE POLICY storage_event_objects_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('event-originals', 'event-previews', 'event-covers')
    AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    AND public.has_event_role(split_part(name, '/', 1)::uuid, ARRAY['owner', 'editor'])
  );

CREATE POLICY storage_event_objects_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('event-originals', 'event-previews', 'event-covers', 'event-archives')
    AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    AND public.has_event_role(split_part(name, '/', 1)::uuid, ARRAY['owner', 'editor'])
  );
