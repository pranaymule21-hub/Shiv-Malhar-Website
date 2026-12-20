import { describe, expect, it } from "vitest";

import {
  filterPublicUnitPhotoPaths,
  isDirectMediaUrl,
  isVideoPath,
  pickThumbnailUrl,
} from "@/lib/unit-photo-access";

describe("public unit photo access", () => {
  it("only returns requested paths referenced by public units", () => {
    expect(
      filterPublicUnitPhotoPaths(
        ["unit-1/front.jpg", "private/unlisted.jpg"],
        ["unit-1/front.jpg"],
      ),
    ).toEqual(["unit-1/front.jpg"]);
  });

  it("removes duplicate paths before signing", () => {
    expect(
      filterPublicUnitPhotoPaths(["unit-1/front.jpg", "unit-1/front.jpg"], ["unit-1/front.jpg"]),
    ).toEqual(["unit-1/front.jpg"]);
  });

  it("identifies video paths including signed URLs with query parameters", () => {
    expect(isVideoPath("201/WhatsApp_Video.mp4")).toBe(true);
    expect(
      isVideoPath(
        "https://example.supabase.co/storage/v1/object/sign/unit-photos/tour.MP4?token=abc",
      ),
    ).toBe(true);
    expect(isVideoPath("201/photo.jpeg?token=abc")).toBe(false);
  });

  it("identifies direct URLs vs storage paths", () => {
    expect(isDirectMediaUrl("/images/building-hero.png")).toBe(true);
    expect(isDirectMediaUrl("https://cdn.example.com/photo.jpg")).toBe(true);
    expect(isDirectMediaUrl("201/photo.jpg")).toBe(false);
  });

  it("picks the first non-video image for card thumbnails, falling back to video if needed", () => {
    expect(pickThumbnailUrl(["clip.mp4", "living.jpg", "kitchen.jpg"])).toBe("living.jpg");
    expect(pickThumbnailUrl(["clip.mp4"])).toBe("clip.mp4");
    expect(pickThumbnailUrl([])).toBeUndefined();
  });
});
