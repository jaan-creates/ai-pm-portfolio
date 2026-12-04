import { createAdminClient } from "@/lib/supabase-admin";

export async function getAuthenticatedUser(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.client.auth.getUser(match[1]);
  if (error || !data.user?.id || !data.user.email) return null;
  return { admin, user: data.user };
}

