import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, CalendarCheck, Home, Loader2, XCircle } from "lucide-react";
import { CustomerHeader } from "@/components/CustomerHeader";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyBookings } from "@/lib/bookings";
import { floorLabel, formatINR, getErrorMessage } from "@/lib/units";

export const Route = createFileRoute("/_authenticated/my-bookings")({
  head: () => ({
    meta: [{ title: "My Bookings — Shiv Malhar" }, { name: "robots", content: "noindex" }],
  }),
  component: MyBookingsPage,
});

function BookingStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: "bg-maintenance text-maintenance-foreground",
    approved: "bg-available text-available-foreground",
    rejected: "bg-destructive text-destructive-foreground",
    cancelled: "bg-occupied text-occupied-foreground",
    completed: "bg-primary text-primary-foreground",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${map[status] ?? "bg-muted text-foreground"}`}
    >
      {status}
    </span>
  );
}

function MyBookingsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "past">("all");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-bookings"],
    queryFn: fetchMyBookings,
  });

  const cancelBooking = useMutation({
    mutationFn: async (bookingId: string) => {
      const { error } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", bookingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setActionError(null);
      setConfirmCancelId(null);
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: (err) => {
      setActionError(getErrorMessage(err, "Could not cancel this booking request."));
    },
  });

  const filtered = useMemo(() => {
    const list = data ?? [];
    if (filter === "pending") return list.filter((b) => b.status === "pending");
    if (filter === "approved") return list.filter((b) => b.status === "approved");
    if (filter === "past")
      return list.filter((b) => ["rejected", "cancelled", "completed"].includes(b.status));
    return list;
  }, [data, filter]);

  return (
    <div className="min-h-screen bg-background">
      <CustomerHeader active="bookings" />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">My Bookings & Visits</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Track your flat booking requests and scheduled property visits.
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            <Home className="h-4 w-4" />
            Browse Flats
          </Link>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: "All" },
              { id: "pending", label: "Pending" },
              { id: "approved", label: "Approved" },
              { id: "past", label: "History" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                filter === f.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {actionError && <p className="mt-4 text-sm text-destructive">{actionError}</p>}

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-center text-sm text-destructive">
            Could not load your bookings. Please refresh and try again.
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-border bg-card p-12 text-center shadow-soft">
            <CalendarCheck className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 font-medium text-foreground">No booking requests yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open any unit on the home page to schedule a visit or submit a booking request.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            >
              View available flats
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {filtered.map((b) => (
              <article
                key={b.id}
                className="rounded-3xl border border-border bg-card p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">
                        {b.units ? `Unit ${b.units.unit_number}` : "Rental Unit"}
                      </h2>
                      <BookingStatusBadge status={b.status} />
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                        {b.booking_type === "visit" ? "Property Visit" : "Room Booking"}
                      </span>
                    </div>
                    {b.units && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {b.units.property_type} · {floorLabel(b.units.floor_number)}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    Requested {new Date(b.created_at).toLocaleDateString("en-IN")}
                  </div>
                </div>

                <div className="mt-4 grid gap-3 rounded-2xl bg-muted/60 p-4 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {b.booking_type === "visit" ? "Visit date" : "Preferred move-in"}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
                      <Calendar className="h-3.5 w-3.5 text-primary" />
                      {b.move_in_date}
                    </p>
                    {b.preferred_visit_time && (
                      <p className="text-xs text-muted-foreground">{b.preferred_visit_time}</p>
                    )}
                    {b.move_out_date && (
                      <p className="text-xs text-muted-foreground">Until {b.move_out_date}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Rent / Deposit snapshot
                    </p>
                    <p className="mt-0.5 font-semibold">{formatINR(b.monthly_rent_snapshot)}/mo</p>
                    <p className="text-xs text-muted-foreground">
                      Deposit: {formatINR(b.security_deposit_snapshot)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Payment status
                    </p>
                    <p className="mt-0.5 font-semibold capitalize">{b.payment_status}</p>
                    <p className="text-xs text-muted-foreground">Payable directly to owner</p>
                  </div>
                </div>

                {b.customer_notes && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Your note:</span>{" "}
                    {b.customer_notes}
                  </p>
                )}
                {b.admin_notes && (
                  <p className="mt-2 rounded-xl bg-accent/50 px-3 py-2 text-sm text-accent-foreground">
                    <span className="font-semibold">Owner update:</span> {b.admin_notes}
                  </p>
                )}

                {b.status === "pending" && (
                  <div className="mt-4 flex justify-end">
                    {confirmCancelId === b.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Cancel this request?</span>
                        <button
                          type="button"
                          disabled={cancelBooking.isPending}
                          onClick={() => cancelBooking.mutate(b.id)}
                          className="rounded-lg bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground"
                        >
                          Yes, cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(b.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-destructive"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel request
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
