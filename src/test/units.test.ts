import { describe, expect, it } from "vitest";

import {
  buildEnquiriesCsv,
  filterAndSortUnits,
  floorLabel,
  formatINR,
  getErrorMessage,
  telHref,
  type Unit,
  validatePhoneNumber,
  whatsappLink,
} from "@/lib/units";

const sampleUnits: Unit[] = [
  {
    id: "1",
    unit_number: "G-01",
    floor_number: 0,
    property_type: "1RK",
    monthly_rent: 5500,
    security_deposit: 15000,
    status: "Occupied",
    description: "Ground floor 1RK",
    image_urls: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "2",
    unit_number: "202",
    floor_number: 2,
    property_type: "1BHK",
    monthly_rent: 8500,
    security_deposit: 20000,
    status: "Available",
    description: "Spacious corner flat",
    image_urls: ["202/a.jpg"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "3",
    unit_number: "101",
    floor_number: 1,
    property_type: "2BHK",
    monthly_rent: 12500,
    security_deposit: 25000,
    status: "Maintenance",
    description: null,
    image_urls: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("units helpers", () => {
  it("formats INR and floor labels", () => {
    expect(formatINR(8500)).toBe("₹8,500");
    expect(floorLabel(0)).toBe("Ground Floor");
    expect(floorLabel(2)).toBe("2nd Floor");
    expect(floorLabel(4)).toBe("4th Floor");
    expect(floorLabel(5)).toBe("5th Floor");
    expect(floorLabel(6)).toBe("Floor 6");
  });

  it("builds safe WhatsApp and tel links", () => {
    expect(whatsappLink("+91 93714 82221", "Hi")).toBe("https://wa.me/919371482221?text=Hi");
    expect(whatsappLink("")).toBe("#");
    expect(telHref("+91 93714 82221")).toBe("tel:+919371482221");
    expect(telHref("")).toBe("#");
  });

  it("validates phone numbers", () => {
    expect(validatePhoneNumber("")).toBe("Please enter your phone number.");
    expect(validatePhoneNumber("12345")).toBe("Please enter a valid 10-digit phone number.");
    expect(validatePhoneNumber("+91 98765 43210")).toBeNull();
  });

  it("extracts readable errors from Supabase and Postgres error objects", () => {
    expect(getErrorMessage({ code: "23505", message: "duplicate key" })).toContain(
      "already exists",
    );
    expect(getErrorMessage({ code: "42501" })).toContain("permission");
    expect(getErrorMessage(new Error("Custom error"))).toBe("Custom error");
  });

  it("filters and sorts units cleanly without status mismatch when showAll is false", () => {
    expect(
      filterAndSortUnits(sampleUnits, {
        showAll: false,
        floorFilter: "all",
        typeFilter: "all",
        statusFilter: "Occupied",
        rentFilter: "all",
        sort: "floor",
      }).map((u) => u.unit_number),
    ).toEqual(["202"]);

    expect(
      filterAndSortUnits(sampleUnits, {
        showAll: true,
        search: "corner",
        floorFilter: "all",
        typeFilter: "all",
        statusFilter: "all",
        rentFilter: "all",
        sort: "floor",
      }).map((u) => u.unit_number),
    ).toEqual(["202"]);

    expect(
      filterAndSortUnits(sampleUnits, {
        showAll: true,
        floorFilter: "all",
        typeFilter: "all",
        statusFilter: "all",
        rentFilter: "under-7000",
        sort: "floor",
      }).map((u) => u.unit_number),
    ).toEqual(["G-01"]);

    expect(
      filterAndSortUnits(sampleUnits, {
        showAll: true,
        floorFilter: "all",
        typeFilter: "all",
        statusFilter: "all",
        rentFilter: "all",
        sort: "rent-desc",
      }).map((u) => u.unit_number),
    ).toEqual(["101", "202", "G-01"]);
  });

  it("exports enquiries CSV with proper escaping", () => {
    const csv = buildEnquiriesCsv([
      {
        id: "e1",
        name: 'Asha "Patil"',
        phone: "9876543210",
        email: "asha@example.com",
        enquiry_type: "enquiry",
        preferred_visit_date: null,
        status: "new",
        message: "Visit tomorrow",
        unit_id: "2",
        user_id: null,
        created_at: "2026-12-18T10:00:00.000Z",
        updated_at: "2026-12-18T10:00:00.000Z",
        units: { unit_number: "202" },
      },
    ]);
    expect(csv).toContain('"Date","Name","Phone","Unit","Message"');
    expect(csv).toContain('"Asha ""Patil"""');
    expect(csv).toContain('"202"');
  });
});
