import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { isDirectMediaUrl } from "./unit-photo-access";

export type Unit = Tables<"units">;
export type SiteSettings = Tables<"site_settings">;
export type ContactSubmission = Tables<"contact_submissions">;

export const PROPERTY_TYPES = ["Single Room", "1RK", "1BHK", "2BHK"] as const;
export const UNIT_STATUSES = ["Available", "Occupied", "Maintenance"] as const;
export const ENQUIRY_STATUSES = ["new", "contacted", "closed"] as const;
export const FLOORS = [
  { value: 0, label: "Ground Floor" },
  { value: 1, label: "1st Floor" },
  { value: 2, label: "2nd Floor" },
  { value: 3, label: "3rd Floor" },
  { value: 4, label: "4th Floor" },
  { value: 5, label: "5th Floor" },
] as const;

export function floorLabel(floor: number): string {
  return FLOORS.find((f) => f.value === floor)?.label ?? `Floor ${floor}`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Resolves a storage path in the public `unit-photos` bucket (or a direct URL)
 * to a browser-loadable media URL.
 */
export function resolveMediaUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return "";
  if (isDirectMediaUrl(pathOrUrl)) return pathOrUrl;
  const { data } = supabase.storage.from("unit-photos").getPublicUrl(pathOrUrl);
  return data.publicUrl;
}

/** Resolves an array of storage paths / URLs into display URLs. */
export async function signPhotoUrls(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  return paths.map(resolveMediaUrl).filter(Boolean);
}

/** Returns a path -> display URL map without losing index alignment. */
export async function signPhotoMap(paths: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const path of paths) {
    const resolved = resolveMediaUrl(path);
    if (resolved) {
      result[path] = resolved;
    }
  }
  return result;
}

export async function fetchUnits(): Promise<Unit[]> {
  const { data, error } = await supabase
    .from("units")
    .select("*")
    .order("floor_number")
    .order("unit_number");
  if (error) throw error;
  return data;
}

export async function fetchSettings(): Promise<SiteSettings> {
  const { data, error } = await supabase.from("site_settings").select("*").eq("id", 1).single();
  if (error) throw error;
  return data;
}

export function whatsappLink(number: string, text?: string): string {
  const digits = number.replace(/[^0-9]/g, "");
  if (!digits) return "#";
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, "");
  return cleaned ? `tel:${cleaned}` : "#";
}

export function validatePhoneNumber(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return "Please enter your phone number.";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return "Please enter a valid 10-digit phone number.";
  }
  return null;
}

export function getErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; message?: unknown };
    if (record.code === "23505") {
      return "A unit with that unit number already exists. Please use a different unit number.";
    }
    if (record.code === "23P01") {
      return "These dates conflict with an already approved booking for this unit.";
    }
    if (record.code === "23503") {
      return "This unit has existing booking records and cannot be deleted. You can mark it as Occupied or Maintenance instead.";
    }
    if (record.code === "42501") {
      return "You do not have permission to perform this action.";
    }
    if (typeof record.message === "string" && record.message.trim().length > 0) {
      return record.message;
    }
  }
  if (typeof error === "string" && error.trim().length > 0) return error;
  return fallback;
}

export type UnitFilterOptions = {
  showAll: boolean;
  search?: string;
  floorFilter: string;
  typeFilter: string;
  statusFilter: string;
  rentFilter: string;
  sort: string;
};

export function filterAndSortUnits(units: readonly Unit[], opts: UnitFilterOptions): Unit[] {
  let list = [...units];
  if (!opts.showAll) {
    list = list.filter((u) => u.status === "Available");
  } else if (opts.statusFilter !== "all") {
    list = list.filter((u) => u.status === opts.statusFilter);
  }

  const query = opts.search?.trim().toLowerCase() ?? "";
  if (query) {
    list = list.filter(
      (u) =>
        u.unit_number.toLowerCase().includes(query) ||
        u.property_type.toLowerCase().includes(query) ||
        floorLabel(u.floor_number).toLowerCase().includes(query) ||
        (u.description?.toLowerCase().includes(query) ?? false),
    );
  }

  if (opts.floorFilter !== "all") {
    list = list.filter((u) => u.floor_number === Number(opts.floorFilter));
  }
  if (opts.typeFilter !== "all") {
    list = list.filter((u) => u.property_type === opts.typeFilter);
  }
  if (opts.rentFilter !== "all") {
    if (opts.rentFilter === "under-7000") {
      list = list.filter((u) => u.monthly_rent < 7000);
    } else if (opts.rentFilter === "7000-11000") {
      list = list.filter((u) => u.monthly_rent >= 7000 && u.monthly_rent <= 11000);
    } else if (opts.rentFilter === "above-11000") {
      list = list.filter((u) => u.monthly_rent > 11000);
    }
  }

  if (opts.sort === "rent-asc") {
    list.sort((a, b) => a.monthly_rent - b.monthly_rent);
  } else if (opts.sort === "rent-desc") {
    list.sort((a, b) => b.monthly_rent - a.monthly_rent);
  } else {
    list.sort(
      (a, b) => a.floor_number - b.floor_number || a.unit_number.localeCompare(b.unit_number),
    );
  }

  return list;
}

export type EnquiryWithUnit = ContactSubmission & {
  units?: { unit_number: string } | null;
};

export function buildEnquiriesCsv(rows: readonly EnquiryWithUnit[]): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = [
    "Date",
    "Name",
    "Phone",
    "Unit",
    "Message",
    "Email",
    "Type",
    "Preferred Visit",
    "Status",
  ]
    .map(escape)
    .join(",");
  const body = rows.map((row) =>
    [
      new Date(row.created_at).toISOString(),
      row.name,
      row.phone,
      row.units?.unit_number ?? "General",
      row.message ?? "",
      row.email ?? "",
      row.enquiry_type,
      row.preferred_visit_date ?? "",
      row.status,
    ]
      .map(escape)
      .join(","),
  );
  return [header, ...body].join("\n");
}
