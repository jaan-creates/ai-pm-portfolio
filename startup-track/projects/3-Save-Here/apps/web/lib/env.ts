import { z } from "zod";

const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});
const capturePepperSchema = z.string().min(32);

export function getServerEnv() {
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) return null;
  return parsed.data;
}

export function getCaptureTokenPepper() {
  const parsed = capturePepperSchema.safeParse(process.env.CAPTURE_TOKEN_PEPPER);
  return parsed.success ? parsed.data : null;
}
