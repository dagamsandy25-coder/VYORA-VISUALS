import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(100),
  studioName: z.string().trim().min(2, "Studio name is required.").max(120),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(100),
  studio_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().nullable(),
  default_expiry_days: z.coerce.number().int().min(1).max(3650),
});

export const createEventSchema = z.object({
  title: z.string().trim().min(2, "Event name is required.").max(160),
  bride_name: z.string().trim().min(1, "Bride name is required.").max(120),
  groom_name: z.string().trim().min(1, "Groom name is required.").max(120),
  event_date: z.string().trim().optional().nullable(),
  venue: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  visibility: z.enum(["private", "link_only", "public"]).default("link_only"),
  guest_access_enabled: z.boolean().default(true),
  expires_at: z.string().trim().optional().nullable(),
  pin: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4,16}$/, "PIN must be 4–16 alphanumeric characters.")
    .optional()
    .or(z.literal("")),
});

export const updateEventSchema = createEventSchema.partial().extend({
  status: z.enum(["draft", "active", "archived"]).optional(),
  is_pin_enabled: z.boolean().optional(),
  clear_pin: z.boolean().optional(),
  gallery_settings: z
    .object({
      allow_original_download: z.boolean().optional(),
      allow_preview_download: z.boolean().optional(),
      allow_batch_download: z.boolean().optional(),
      allow_whatsapp_share: z.boolean().optional(),
      show_cover_banner: z.boolean().optional(),
      watermark_enabled: z.boolean().optional(),
      sort_order: z
        .enum(["taken_desc", "taken_asc", "uploaded_desc", "uploaded_asc"])
        .optional(),
    })
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email("Valid collaborator email is required."),
  role: z.enum(["editor", "viewer"]).default("editor"),
});

export const initUploadSchema = z.object({
  batch_id: z.string().uuid().optional().nullable(),
  filename: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().min(3).max(120),
  file_size_bytes: z.coerce
    .number()
    .int()
    .positive()
    .max(104857600, "File exceeds 100 MB limit."),
  sha256_hash: z
    .string()
    .regex(/^[a-f0-9]{64}$/i, "Valid SHA-256 hash is required."),
  width: z.coerce.number().int().positive().optional().nullable(),
  height: z.coerce.number().int().positive().optional().nullable(),
  taken_at: z.string().datetime().optional().nullable(),
  replace_photo_id: z.string().uuid().optional().nullable(),
});

export const pinVerifySchema = z.object({
  pin: z.string().trim().min(4, "Enter gallery PIN.").max(16),
});

export const zipRequestSchema = z.object({
  photo_ids: z
    .array(z.string().uuid())
    .min(1, "Select at least one photograph.")
    .max(200, "Maximum 200 photographs per ZIP archive."),
  variant: z.enum(["original", "preview"]).default("original"),
});
