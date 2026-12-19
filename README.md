# SANDY PHOTO SHARE

**The Ultimate Photo Gallery & QR Sharing Experience.**

A luxury wedding and event photography delivery SaaS built with Next.js App Router, TypeScript (strict mode), Tailwind CSS, Supabase (Auth, PostgreSQL with Row Level Security, Private Storage), Sharp, `qrcode`, and `pdf-lib`.

---

## Key Capabilities

- **Photographer Studio Dashboard (`/dashboard`)**:
  - Real Supabase authentication (`/login`, `/register`), protected routes, and studio profile settings (`/dashboard/settings`).
  - Full event lifecycle management (`/dashboard/events`, `/dashboard/events/new`, `/dashboard/events/[id]`): create, edit, archive/restore, delete with confirmation, cover upload, team collaborators (`event_members`), optional PIN protection (`scrypt`), expiry date, and instant share-token revocation.
- **Direct-to-Storage Batch Upload Engine (`/dashboard/events/[id]/photos`)**:
  - Drag-and-drop & file picker supporting hundreds of JPEG, PNG, WebP, and optional camera RAW archive files.
  - Client & server SHA-256 duplicate detection, magic-byte validation, bounded concurrency (3 concurrent uploads), individual & overall batch progress bars, pause/resume queue, cancellation, and exponential-backoff retry.
  - Server-side `sharp` pipeline preserving EXIF orientation and ICC color profiles, generating 480px WebP thumbnails and 1920px WebP previews while leaving originals untouched.
- **QR Code & Luxury Printable Poster Generator (`/dashboard/events/[id]/qr`)**:
  - Generates high-resolution PNG, vector SVG, and print-ready A4 Luxury PDF posters (`SANDY PHOTO SHARE` / `SCAN TO VIEW WEDDING PHOTOS` / `YOUR MEMORIES. YOUR MOMENTS.` / `CAPTURED WITH LOVE.`).
  - Adding photos keeps the QR code unchanged; regenerating the share token revokes old QR codes immediately.
- **Mobile-First Guest Gallery (`/g/[token]`)**:
  - Zero guest registration required.
  - Dedicated screens for PIN entry (rate-limited, `HttpOnly` HMAC-signed session cookie), expired galleries, disabled galleries, and revoked links.
  - Responsive grid with lazy loading, cursor-based pagination, full-screen swipeable lightbox, single original/preview download, multi-select streaming ZIP download jobs (`archiver`), WhatsApp sharing, and Web Share API integration.

---

## Local Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Create `.env.local`** from `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Fill in:
   - `NEXT_PUBLIC_APP_URL` (e.g., `http://localhost:3000`)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only)
   - `GUEST_SESSION_SECRET` (minimum 32 random characters; e.g. `openssl rand -hex 32`)
   - `IP_HASH_SALT` (random string; e.g. `openssl rand -hex 16`)

3. **Apply Supabase SQL Migrations**:
   Using Supabase CLI (`supabase db push`) or running the SQL files in order in the Supabase SQL Editor:
   - `supabase/migrations/202612120001_initial_schema.sql`
   - `supabase/migrations/202612120002_rls_and_storage.sql`

4. **Start the development server**:
   ```bash
   npm run dev
   ```

---

## Verification & Testing

```bash
npm run typecheck    # TypeScript strict checks
npm run lint         # ESLint checks
npm run test         # Vitest unit & integration tests
npm run build        # Production Next.js build
npx playwright test  # Browser E2E tests (Desktop Chrome, iPhone Safari, Android Chrome)
```

---

## Production Deployment (Vercel + Supabase)

1. Provision a production Supabase project and push `supabase/migrations/*.sql`.
2. Verify all 4 storage buckets (`event-originals`, `event-previews`, `event-covers`, `event-archives`) remain **private** (`public = false`).
3. Create a Vercel project connected to this repository and configure all environment variables from `.env.example` (`NEXT_PUBLIC_APP_URL` set to your live HTTPS domain).
4. Deploy (`vercel --prod` or Git push). `vercel.json` configures extended memory/duration for Sharp image processing and streaming ZIP generation.

---

## Backup and Recovery

- **Database**: Enable Supabase Point-in-Time Recovery (PITR) or daily automated PostgreSQL backups (`pg_dump --schema=public`).
- **Original Photographs**: Stored unmodified in the private `event-originals` bucket. Periodically replicate `event-originals` to secondary cold object storage (e.g. AWS S3 / Cloudflare R2 via rclone or S3-compatible sync).
- **Ephemeral Archives**: `event-archives` stores temporary ZIP downloads that expire after 1 hour and are automatically cleaned up by the ZIP worker; they do not require backup.
- **Recovery Drill**: Restore PostgreSQL snapshot first, verify `events` & `photos.storage_original_path` integrity, then re-run `/api/events/[id]/uploads/[photoId]/process` if WebP previews ever need regeneration from `event-originals`.
