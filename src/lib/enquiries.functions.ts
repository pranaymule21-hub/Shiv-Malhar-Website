import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { checkRateLimit } from "./rate-limit";

const enquiryInputSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(120, "Name is too long."),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => {
        const digits = val.replace(/\D/g, "");
        return digits.length >= 10 && digits.length <= 15;
      },
      { message: "Please enter a valid 10-digit phone number." },
    ),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((val) => val === "" || z.string().email().safeParse(val).success, {
      message: "Please enter a valid email address.",
    })
    .optional()
    .default(""),
  message: z
    .string()
    .trim()
    .max(2000, "Message must be under 2000 characters.")
    .optional()
    .default(""),
  unit_id: z.string().uuid("Invalid unit selected.").nullable().optional().default(null),
  enquiry_type: z.enum(["enquiry", "visit"]).optional().default("enquiry"),
  preferred_visit_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid visit date.")
    .nullable()
    .optional()
    .default(null),
  // Honeypot field: bots often fill hidden fields; real users leave it empty.
  website: z.string().max(200).optional().default(""),
});

function createServerAnonClient(accessToken?: string) {
  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (!url || !key) {
    throw new Error("Server Supabase configuration is missing.");
  }

  return createClient<Database>(url, key, {
    global: {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getClientIp(request: Request | undefined): string {
  if (!request) return "unknown";
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export const submitPublicEnquiry = createServerFn({ method: "POST" })
  .inputValidator((input) => enquiryInputSchema.parse(input))
  .handler(async ({ data }) => {
    // Silently succeed on honeypot trigger to avoid teaching spammers.
    if (data.website.trim().length > 0) {
      return { ok: true as const };
    }

    const request = getRequest();
    const clientIp = getClientIp(request);
    const rate = checkRateLimit(`enquiry:${clientIp}`, 6, 10 * 60 * 1000);
    if (!rate.allowed) {
      throw new Error(
        `Too many enquiries submitted recently. Please wait ${Math.ceil(rate.retryAfterSeconds / 60)} minute(s) or call the owner directly.`,
      );
    }

    const authHeader = request?.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const supabase = createServerAnonClient(token);

    let userId: string | null = null;
    if (token) {
      const { data: userData } = await supabase.auth.getUser(token);
      userId = userData.user?.id ?? null;
    }

    const { error } = await supabase.from("contact_submissions").insert({
      name: data.name,
      phone: data.phone,
      email: data.email ? data.email : null,
      message: data.message ? data.message : null,
      unit_id: data.unit_id,
      enquiry_type: data.enquiry_type,
      preferred_visit_date: data.preferred_visit_date,
      user_id: userId,
      status: "new",
    });

    if (error) {
      throw new Error(error.message || "Could not submit your enquiry. Please try again.");
    }

    return { ok: true as const };
  });
