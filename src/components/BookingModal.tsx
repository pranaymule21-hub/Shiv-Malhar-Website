import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CheckCircle2, Loader2, LogIn, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchCurrentUserRoles } from "@/lib/auth";
import { VISIT_TIME_SLOTS, validateBookingDates } from "@/lib/bookings";
import { formatINR, getErrorMessage, type Unit, validatePhoneNumber } from "@/lib/units";

export function BookingModal({ unit, onClose }: { unit: Unit; onClose: () => void }) {
  const queryClient = useQueryClient();
  const canBookFlat = unit.status === "Available";
  const canScheduleVisit = unit.status !== "Maintenance";

  const { data: roleInfo, isLoading: authLoading } = useQuery({
    queryKey: ["current-user-roles"],
    queryFn: fetchCurrentUserRoles,
  });

  const { data: profile } = useQuery({
    queryKey: ["my-profile-summary", roleInfo?.userId],
    queryFn: async () => {
      if (!roleInfo?.userId) return null;
      const { data } = await supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", roleInfo.userId)
        .maybeSingle();
      return data;
    },
    enabled: Boolean(roleInfo?.userId),
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const [bookingType, setBookingType] = useState<"booking" | "visit">(
    canBookFlat ? "booking" : "visit",
  );
  const [moveInDate, setMoveInDate] = useState(todayStr);
  const [moveOutDate, setMoveOutDate] = useState("");
  const [visitTime, setVisitTime] = useState<string>(VISIT_TIME_SLOTS[0]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [prefilled, setPrefilled] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (profile && !prefilled) {
      if (profile.full_name) setCustomerName(profile.full_name);
      if (profile.phone) setCustomerPhone(profile.phone);
      setPrefilled(true);
    }
  }, [profile, prefilled]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!roleInfo) throw new Error("Please sign in to submit a booking request.");
      const name = customerName.trim();
      if (!name) throw new Error("Please enter your full name.");
      const phoneErr = validatePhoneNumber(customerPhone);
      if (phoneErr) throw new Error(phoneErr);

      const dateErr = validateBookingDates(
        moveInDate,
        bookingType === "booking" && moveOutDate ? moveOutDate : null,
        todayStr,
      );
      if (dateErr) throw new Error(dateErr);

      const { error } = await supabase.from("bookings").insert({
        unit_id: unit.id,
        user_id: roleInfo.userId,
        booking_type: bookingType,
        move_in_date: moveInDate,
        move_out_date: bookingType === "booking" && moveOutDate ? moveOutDate : null,
        preferred_visit_time: bookingType === "visit" ? visitTime : null,
        customer_name: name,
        customer_phone: customerPhone.trim(),
        customer_notes: customerNotes.trim() || null,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      setValidationError(null);
      setDone(true);
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: (err) => {
      setValidationError(getErrorMessage(err, "Could not submit your request. Please try again."));
    },
  });

  const redirectTarget = `/?unit=${encodeURIComponent(unit.unit_number)}`;
  const inputCls =
    "mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Request booking or visit for unit ${unit.unit_number}`}
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-6 shadow-lift sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {authLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        ) : !roleInfo ? (
          <div className="py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <LogIn className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-semibold">Sign in to Book or Schedule a Visit</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Create a free customer account or sign in so you can track your booking request and
              receive updates from the owner for Unit {unit.unit_number}.
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <Link
                to="/auth"
                search={{ redirect: redirectTarget }}
                className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                Sign in
              </Link>
              <Link
                to="/auth"
                search={{ mode: "signup", redirect: redirectTarget }}
                className="flex-1 rounded-xl border border-border px-4 py-2.5 text-center text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                Create account
              </Link>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        ) : !canScheduleVisit ? (
          <div className="py-4 text-center">
            <h3 className="text-xl font-semibold">Unit {unit.unit_number} Under Maintenance</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Bookings and visits are paused while this unit is under maintenance. You can still
              send a general enquiry to the owner.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Close
            </button>
          </div>
        ) : done ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-available" />
            <h3 className="mt-4 text-xl font-semibold">
              {bookingType === "visit" ? "Visit Scheduled!" : "Booking Request Sent!"}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Your {bookingType === "visit" ? "visit request" : "booking request"} for Unit{" "}
              {unit.unit_number} on {moveInDate} has been submitted and is pending owner review.
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                to="/my-bookings"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                <CalendarCheck className="h-4 w-4" /> View My Bookings
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl font-semibold">Unit {unit.unit_number}</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {unit.property_type} · {formatINR(unit.monthly_rent)}/mo · Deposit{" "}
                  {formatINR(unit.security_deposit)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
              <button
                type="button"
                disabled={!canBookFlat}
                onClick={() => setBookingType("booking")}
                className={`rounded-lg py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  bookingType === "booking"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Request Booking
              </button>
              <button
                type="button"
                onClick={() => setBookingType("visit")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  bookingType === "visit"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Schedule Visit
              </button>
            </div>
            {!canBookFlat && (
              <p className="mt-2 text-xs text-muted-foreground">
                This unit is currently marked as {unit.status}. You can still schedule a visit or
                enquire for future availability.
              </p>
            )}

            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                setValidationError(null);
                submit.mutate();
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="bk-in" className="text-sm font-medium">
                    {bookingType === "visit" ? "Preferred visit date" : "Preferred move-in"}
                  </label>
                  <input
                    id="bk-in"
                    type="date"
                    required
                    min={todayStr}
                    value={moveInDate}
                    onChange={(e) => setMoveInDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
                {bookingType === "booking" ? (
                  <div>
                    <label htmlFor="bk-out" className="text-sm font-medium">
                      Move-out (optional)
                    </label>
                    <input
                      id="bk-out"
                      type="date"
                      min={moveInDate || todayStr}
                      value={moveOutDate}
                      onChange={(e) => setMoveOutDate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="bk-slot" className="text-sm font-medium">
                      Time slot
                    </label>
                    <select
                      id="bk-slot"
                      value={visitTime}
                      onChange={(e) => setVisitTime(e.target.value)}
                      className={inputCls}
                    >
                      {VISIT_TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="bk-name" className="text-sm font-medium">
                  Full name
                </label>
                <input
                  id="bk-name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputCls}
                  placeholder="Your full name"
                />
              </div>

              <div>
                <label htmlFor="bk-phone" className="text-sm font-medium">
                  Phone number
                </label>
                <input
                  id="bk-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={inputCls}
                  placeholder="e.g. 98765 43210"
                />
              </div>

              <div>
                <label htmlFor="bk-notes" className="text-sm font-medium">
                  Notes (optional)
                </label>
                <textarea
                  id="bk-notes"
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  className={inputCls}
                  placeholder="Number of occupants, occupation, or preferred time"
                />
              </div>

              <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                No online payment required now. The owner will confirm your request and arrange
                rent/deposit directly.
              </p>

              {validationError && <p className="text-sm text-destructive">{validationError}</p>}

              <button
                type="submit"
                disabled={submit.isPending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {bookingType === "visit" ? "Request visit" : "Submit booking request"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
