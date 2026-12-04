import { afterEach, expect, it, vi } from "vitest";
const { createClient } = vi.hoisted(() => ({ createClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
it("reuses the client configured from runtime public settings when build-time settings are absent", async () => {
  vi.stubGlobal("window", {});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  const { configureSupabaseBrowserClient, createSupabaseBrowserClient } = await import("./supabase-browser");
  expect(createSupabaseBrowserClient()).toBeNull();
  const configured = configureSupabaseBrowserClient("https://fixture.supabase.co", "synthetic-public-key");
  expect(createSupabaseBrowserClient()).toBe(configured);
  expect(createClient).toHaveBeenCalledTimes(1);
});
