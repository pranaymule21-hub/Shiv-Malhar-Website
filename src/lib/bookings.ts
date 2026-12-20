import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Booking = Tables<"bookings">;

export type BookingWithUnit = Booking & {
  units?: {
    unit_number: string;
    floor_number: number;
    property_type: string;
    status: string;
  } | null;
};

export type AdminBookingWithDetails = BookingWithUnit & {
  profile?: {
    full_name: string;
    email: string | null;
    phone: string | null;
  } | null;
};

export const BOOKING_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "completed",
] as const;

export const BOOKING_TYPES = ["booking", "visit"] as const;

export const VISIT_TIME_SLOTS = [
  "Morning (9:00 AM – 12:00 PM)",
  "Afternoon (12:00 PM – 4:00 PM)",
  "Evening (4:00 PM – 7:30 PM)",
] as const;

export type DateInterval = {
  move_in_date: string;
  move_out_date: string | null;
};

/** Returns true if two half-open `[move_in_date, move_out_date)` ranges overlap. */
export function doDateRangesOverlap(a: DateInterval, b: DateInterval): boolean {
  const aStart = a.move_in_date;
  const aEnd = a.move_out_date ?? "9999-12-31";
  const bStart = b.move_in_date;
  const bEnd = b.move_out_date ?? "9999-12-31";
  return aStart < bEnd && bStart < aEnd;
}

export function validateBookingDates(
  moveInDate: string,
  moveOutDate: string | null,
  todayStr = new Date().toISOString().slice(0, 10),
): string | null {
  if (!moveInDate) return "Please select a preferred date.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moveInDate)) return "Invalid date format.";
  if (moveInDate < todayStr) return "Please select today or a future date.";
  if (moveOutDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(moveOutDate)) return "Invalid move-out date format.";
    if (moveOutDate <= moveInDate) return "Move-out date must be after move-in date.";
  }
  return null;
}

export async function fetchMyBookings(): Promise<BookingWithUnit[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];

  const { data, error } = await supabase
    .from("bookings")
    .select("*, units(unit_number, floor_number, property_type, status)")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as BookingWithUnit[];
}

export async function fetchAdminBookings(): Promise<AdminBookingWithDetails[]> {
  const { data: rows, error } = await supabase
    .from("bookings")
    .select("*, units(unit_number, floor_number, property_type, status)")
    .order("created_at", { ascending: false });

  if (error) throw error;
  const bookings = (rows ?? []) as BookingWithUnit[];
  const userIds = Array.from(new Set(bookings.map((b) => b.user_id)));

  const profileMap = new Map<
    string,
    { full_name: string; email: string | null; phone: string | null }
  >();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email, phone")
      .in("id", userIds);
    for (const p of profiles ?? []) {
      profileMap.set(p.id, { full_name: p.full_name, email: p.email, phone: p.phone });
    }
  }

  return bookings.map((b) => ({
    ...b,
    profile: profileMap.get(b.user_id) ?? null,
  }));
}

export function buildBookingsCsv(rows: readonly AdminBookingWithDetails[]): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = [
    "Created",
    "Type",
    "Status",
    "Unit",
    "Customer Name",
    "Phone",
    "Email",
    "Move-In / Visit Date",
    "Move-Out Date",
    "Monthly Rent (INR)",
    "Deposit (INR)",
    "Payment Status",
    "Customer Notes",
    "Admin Notes",
  ]
    .map(escape)
    .join(",");

  const body = rows.map((row) =>
    [
      new Date(row.created_at).toISOString(),
      row.booking_type,
      row.status,
      row.units?.unit_number ?? "",
      row.customer_name,
      row.customer_phone,
      row.profile?.email ?? "",
      row.move_in_date,
      row.move_out_date ?? "",
      String(row.monthly_rent_snapshot),
      String(row.security_deposit_snapshot),
      row.payment_status,
      row.customer_notes ?? "",
      row.admin_notes ?? "",
    ]
      .map(escape)
      .join(","),
  );

  return [header, ...body].join("\n");
}
