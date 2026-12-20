import { describe, expect, it } from "vitest";

import {
  type AdminBookingWithDetails,
  buildBookingsCsv,
  doDateRangesOverlap,
  validateBookingDates,
} from "@/lib/bookings";

describe("booking date validation and conflict detection", () => {
  it("validates move-in and move-out dates", () => {
    const today = "2026-12-19";
    expect(validateBookingDates("", null, today)).toBe("Please select a preferred date.");
    expect(validateBookingDates("2026-12-18", null, today)).toBe(
      "Please select today or a future date.",
    );
    expect(validateBookingDates("2026-12-20", "2026-12-20", today)).toBe(
      "Move-out date must be after move-in date.",
    );
    expect(validateBookingDates("2026-12-20", "2026-12-19", today)).toBe(
      "Move-out date must be after move-in date.",
    );
    expect(validateBookingDates("2026-12-20", null, today)).toBeNull();
    expect(validateBookingDates("2026-12-20", "2027-06-20", today)).toBeNull();
  });

  it("detects overlapping and non-overlapping booking ranges accurately", () => {
    expect(
      doDateRangesOverlap(
        { move_in_date: "2026-12-20", move_out_date: "2026-12-25" },
        { move_in_date: "2026-12-25", move_out_date: "2026-12-30" },
      ),
    ).toBe(false);

    expect(
      doDateRangesOverlap(
        { move_in_date: "2026-12-20", move_out_date: "2026-12-26" },
        { move_in_date: "2026-12-25", move_out_date: "2026-12-30" },
      ),
    ).toBe(true);

    expect(
      doDateRangesOverlap(
        { move_in_date: "2026-12-20", move_out_date: null },
        { move_in_date: "2027-03-01", move_out_date: "2027-06-01" },
      ),
    ).toBe(true);
  });

  it("exports bookings CSV with escaped fields", () => {
    const sample: AdminBookingWithDetails[] = [
      {
        id: "b1",
        unit_id: "u1",
        user_id: "user1",
        booking_type: "booking",
        move_in_date: "2026-12-25",
        move_out_date: null,
        preferred_visit_time: null,
        status: "pending",
        monthly_rent_snapshot: 5500,
        security_deposit_snapshot: 15000,
        payment_status: "unpaid",
        payment_reference: null,
        customer_name: 'Rohan "Deshmukh"',
        customer_phone: "9876543210",
        customer_notes: "Working in Magarpatta",
        admin_notes: null,
        reviewed_by: null,
        reviewed_at: null,
        created_at: "2026-12-19T06:00:00.000Z",
        updated_at: "2026-12-19T06:00:00.000Z",
        units: {
          unit_number: "201",
          floor_number: 2,
          property_type: "1RK",
          status: "Available",
        },
        profile: {
          full_name: "Rohan Deshmukh",
          email: "rohan@example.com",
          phone: "9876543210",
        },
      },
    ];

    const csv = buildBookingsCsv(sample);
    expect(csv).toContain('"Rohan ""Deshmukh"""');
    expect(csv).toContain('"201"');
    expect(csv).toContain('"unpaid"');
  });
});
