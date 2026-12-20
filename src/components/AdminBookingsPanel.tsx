import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  CalendarCheck,
  Check,
  Download,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { type AdminBookingWithDetails, BOOKING_STATUSES, buildBookingsCsv } from "@/lib/bookings";
import { floorLabel, formatINR, getErrorMessage, telHref, whatsappLink } from "@/lib/units";

const PAYMENT_STATUSES = ["unpaid", "pending", "paid", "refunded"] as const;

function BookingStatusPill({ status }: { status: string }) {
  const cls =
    status === "approved"
      ? "bg-available text-available-foreground"
      : status === "pending"
        ? "bg-maintenance text-maintenance-foreground"
        : status === "rejected"
          ? "bg-destructive text-destructive-foreground"
          : status === "completed"
            ? "bg-primary text-primary-foreground"
            : "bg-occupied text-occupied-foreground";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
    >
      {status}
    </span>
  );
}

export function AdminBookingsPanel({
  data,
  isLoading,
  isError,
  isAdmin,
  adminUserId,
}: {
  data: AdminBookingWithDetails[] | undefined;
  isLoading: boolean;
  isError: boolean;
  isAdmin: boolean;
  adminUserId: string | undefined;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const updateBooking = useMutation({
    mutationFn: async ({
      id,
      status,
      adminNotes,
      paymentStatus,
    }: {
      id: string;
      status?: string;
      adminNotes?: string;
      paymentStatus?: string;
    }) => {
      const payload: TablesUpdate<"bookings"> = {};
      if (status !== undefined) {
        payload.status = status;
        payload.reviewed_by = adminUserId ?? null;
        payload.reviewed_at = new Date().toISOString();
      }
      if (adminNotes !== undefined) {
        payload.admin_notes = adminNotes.trim() || null;
      }
      if (paymentStatus !== undefined) {
        payload.payment_status = paymentStatus;
      }

      const { error } = await supabase.from("bookings").update(payload).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: (err) => {
      setActionError(getErrorMessage(err, "Could not update booking."));
    },
  });

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (statusFilter !== "all") {
      list = list.filter((b) => b.status === statusFilter);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (b) =>
          b.customer_name.toLowerCase().includes(q) ||
          b.customer_phone.toLowerCase().includes(q) ||
          (b.profile?.email?.toLowerCase().includes(q) ?? false) ||
          (b.units?.unit_number.toLowerCase().includes(q) ?? false) ||
          (b.customer_notes?.toLowerCase().includes(q) ?? false),
      );
    }
    return list;
  }, [data, search, statusFilter]);

  const exportCsv = () => {
    if (!filtered.length) return;
    const csv = buildBookingsCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shiv-malhar-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-destructive">
        Could not load bookings. Make sure your account has admin permissions.
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-12 text-center">
        <CalendarCheck className="mx-auto h-10 w-10 text-muted-foreground/50" />
        <p className="mt-3 font-medium">No booking or visit requests yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Customer booking requests and scheduled visits will appear here for review.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, phone, unit…"
              aria-label="Search bookings"
              className="w-full rounded-xl border border-input bg-card py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter bookings by status"
            className="rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">All statuses</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s} className="capitalize">
                {s}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      {actionError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {actionError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No bookings match your filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((b) => {
            const unitLabel = b.units?.unit_number ? `Unit ${b.units.unit_number}` : "Unit";
            const waUrl = whatsappLink(
              b.customer_phone,
              `Hi ${b.customer_name}, regarding your ${b.booking_type} request for ${unitLabel} at Shiv Malhar.`,
            );
            const draftNote = notesById[b.id] ?? b.admin_notes ?? "";

            return (
              <div
                key={b.id}
                className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{b.customer_name}</span>
                      <span className="text-sm text-muted-foreground">{b.customer_phone}</span>
                      {b.profile?.email && (
                        <span className="text-xs text-muted-foreground">{b.profile.email}</span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                        {unitLabel}
                        {b.units
                          ? ` · ${b.units.property_type} (${floorLabel(b.units.floor_number)})`
                          : ""}
                      </span>
                      <BookingStatusPill status={b.status} />
                      <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                        {b.booking_type === "visit" ? "Visit Request" : "Flat Booking"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={telHref(b.customer_phone)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                    {waUrl !== "#" && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-available px-2.5 py-1.5 text-xs font-semibold text-available-foreground transition hover:opacity-90"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 rounded-xl bg-muted/50 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="uppercase tracking-wide text-muted-foreground">
                      {b.booking_type === "visit" ? "Visit date" : "Move-in / Out"}
                    </span>
                    <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-primary" />
                      {b.move_in_date}
                      {b.move_out_date ? ` → ${b.move_out_date}` : ""}
                    </p>
                    {b.preferred_visit_time && (
                      <p className="text-muted-foreground">{b.preferred_visit_time}</p>
                    )}
                  </div>
                  <div>
                    <span className="uppercase tracking-wide text-muted-foreground">
                      Quoted Rent / Deposit
                    </span>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatINR(b.monthly_rent_snapshot)}/mo · Deposit{" "}
                      {formatINR(b.security_deposit_snapshot)}
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor={`pay-${b.id}`}
                      className="block uppercase tracking-wide text-muted-foreground"
                    >
                      Payment Status
                    </label>
                    <select
                      id={`pay-${b.id}`}
                      disabled={!isAdmin || updateBooking.isPending}
                      value={b.payment_status}
                      onChange={(e) =>
                        updateBooking.mutate({ id: b.id, paymentStatus: e.target.value })
                      }
                      className="mt-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold capitalize outline-none focus:ring-2 focus:ring-ring"
                    >
                      {PAYMENT_STATUSES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {b.customer_notes && (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Customer note:</span>{" "}
                    {b.customer_notes}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={draftNote}
                    disabled={!isAdmin}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [b.id]: e.target.value }))}
                    placeholder="Optional note for customer (e.g. visit confirmation time)…"
                    aria-label={`Admin note for ${b.customer_name}`}
                    className="min-w-48 flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-ring"
                  />
                  {b.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={!isAdmin || updateBooking.isPending}
                        onClick={() =>
                          updateBooking.mutate({
                            id: b.id,
                            status: "approved",
                            adminNotes: draftNote,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-available px-3 py-2 text-xs font-semibold text-available-foreground transition hover:opacity-90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={!isAdmin || updateBooking.isPending}
                        onClick={() =>
                          updateBooking.mutate({
                            id: b.id,
                            status: "rejected",
                            adminNotes: draftNote,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-destructive px-3 py-2 text-xs font-semibold text-destructive-foreground transition hover:opacity-90 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </>
                  )}
                  {b.status === "approved" && (
                    <button
                      type="button"
                      disabled={!isAdmin || updateBooking.isPending}
                      onClick={() =>
                        updateBooking.mutate({
                          id: b.id,
                          status: "completed",
                          adminNotes: draftNote,
                        })
                      }
                      className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                    >
                      Mark Completed
                    </button>
                  )}
                  {b.status !== "pending" && draftNote !== (b.admin_notes ?? "") && (
                    <button
                      type="button"
                      disabled={!isAdmin || updateBooking.isPending}
                      onClick={() =>
                        updateBooking.mutate({
                          id: b.id,
                          adminNotes: draftNote,
                        })
                      }
                      className="rounded-xl border border-border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      Save Note
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
