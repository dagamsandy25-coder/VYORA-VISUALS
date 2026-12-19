export type EventStatus = "draft" | "active" | "archived";
export type EventVisibility = "private" | "link_only" | "public";
export type EventMemberRole = "owner" | "editor" | "viewer";
export type GallerySortOrder =
  | "taken_desc"
  | "taken_asc"
  | "uploaded_desc"
  | "uploaded_asc";
export type PhotoStatus =
  | "queued"
  | "uploading"
  | "uploaded"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled";
export type UploadBatchStatus = "active" | "completed" | "partial" | "cancelled";
export type DownloadType = "single_original" | "single_preview" | "batch_zip";
export type ZipJobStatus =
  | "queued"
  | "processing"
  | "ready"
  | "failed"
  | "expired";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  studio_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  default_expiry_days: number;
  created_at: string;
  updated_at: string;
}

export interface EventRecord {
  id: string;
  photographer_id: string;
  title: string;
  bride_name: string;
  groom_name: string;
  event_date: string | null;
  venue: string | null;
  cover_image_path: string | null;
  description: string | null;
  share_token: string;
  token_version: number;
  pin_hash: string | null;
  is_pin_enabled: boolean;
  visibility: EventVisibility;
  guest_access_enabled: boolean;
  expires_at: string | null;
  status: EventStatus;
  created_at: string;
  updated_at: string;
}

export interface EventMember {
  id: string;
  event_id: string;
  user_id: string;
  role: EventMemberRole;
  invited_by: string | null;
  created_at: string;
}

export interface GallerySettings {
  event_id: string;
  allow_original_download: boolean;
  allow_preview_download: boolean;
  allow_batch_download: boolean;
  allow_whatsapp_share: boolean;
  show_cover_banner: boolean;
  watermark_enabled: boolean;
  sort_order: GallerySortOrder;
  created_at: string;
  updated_at: string;
}

export interface UploadBatch {
  id: string;
  event_id: string;
  created_by: string;
  total_files: number;
  completed_files: number;
  failed_files: number;
  status: UploadBatchStatus;
  created_at: string;
  updated_at: string;
}

export interface PhotoRecord {
  id: string;
  event_id: string;
  batch_id: string | null;
  uploaded_by: string | null;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  width: number | null;
  height: number | null;
  sha256_hash: string | null;
  storage_original_path: string;
  storage_preview_path: string | null;
  storage_thumb_path: string | null;
  is_raw_archive: boolean;
  status: PhotoStatus;
  error_message: string | null;
  retry_count: number;
  taken_at: string | null;
  sort_index: number;
  created_at: string;
  updated_at: string;
}

export interface DownloadLog {
  id: string;
  event_id: string;
  photo_id: string | null;
  download_type: DownloadType;
  actor_type: "guest" | "photographer";
  actor_id: string | null;
  ip_hash: string | null;
  user_agent: string | null;
  bytes_served: number;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  event_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  ip_hash: string | null;
  created_at: string;
}

export interface ZipJob {
  id: string;
  event_id: string;
  requested_by_type: "guest" | "photographer";
  requested_by_id: string | null;
  photo_ids: string[];
  variant: "original" | "preview";
  status: ZipJobStatus;
  total_files: number;
  processed_files: number;
  storage_zip_path: string | null;
  file_size_bytes: number | null;
  error_message: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuestPhotoDTO {
  id: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  width: number | null;
  height: number | null;
  is_raw_archive: boolean;
  taken_at: string | null;
  created_at: string;
  thumb_url: string | null;
  preview_url: string | null;
}
