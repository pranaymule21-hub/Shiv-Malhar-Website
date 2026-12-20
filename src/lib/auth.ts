import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Profile = Tables<"profiles">;

export type UserRoleInfo = {
  userId: string;
  email: string | null;
  isAdmin: boolean;
  isCustomer: boolean;
};

/** Fetches the current authenticated user and their assigned roles from `user_roles`. */
export async function fetchCurrentUserRoles(): Promise<UserRoleInfo | null> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return null;

  const { data: roles } = await supabase.from("user_roles").select("role");
  const roleList = roles ?? [];
  return {
    userId: authData.user.id,
    email: authData.user.email ?? null,
    isAdmin: roleList.some((r) => r.role === "admin"),
    isCustomer: roleList.some((r) => r.role === "customer"),
  };
}

/** Validates an internal redirect search parameter so open redirects are impossible. */
export function sanitizeRedirectPath(redirectTo: unknown): string | undefined {
  if (typeof redirectTo !== "string") return undefined;
  const trimmed = redirectTo.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return undefined;
  return trimmed;
}
