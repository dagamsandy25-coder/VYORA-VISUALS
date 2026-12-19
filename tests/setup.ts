import { vi } from "vitest";

vi.mock("server-only", () => ({}));

process.env.NEXT_PUBLIC_APP_URL = "https://sandyphotoshare.example.com";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key-with-sufficient-length-0001";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-sufficient-length-0001";
process.env.GUEST_SESSION_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.IP_HASH_SALT = "test-salt-value-123";
