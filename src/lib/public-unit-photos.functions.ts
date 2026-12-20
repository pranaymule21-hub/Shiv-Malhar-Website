import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { filterPublicUnitPhotoPaths, isDirectMediaUrl } from "./unit-photo-access";

function buildPublicBucketUrl(storagePath: string): string | null {
  const baseUrl = (process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"])?.replace(
    /\/+$/,
    "",
  );
  if (!baseUrl) return null;
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${baseUrl}/storage/v1/object/public/unit-photos/${encodedPath}`;
}

export const getPublicUnitPhotoUrls = createServerFn({ method: "POST" })
  .inputValidator((input) => z.array(z.string().min(1).max(512)).max(100).parse(input))
  .handler(async ({ data: requestedPaths }) => {
    if (requestedPaths.length === 0) return [];

    const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (!serviceRoleKey) {
      return requestedPaths
        .map((path) => (isDirectMediaUrl(path) ? path : buildPublicBucketUrl(path)))
        .filter((url): url is string => Boolean(url));
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: units, error: unitsError } = await supabaseAdmin
      .from("units")
      .select("image_urls");

    if (unitsError || !units) return [];

    const approvedPaths = filterPublicUnitPhotoPaths(
      requestedPaths,
      units.flatMap((unit) => unit.image_urls),
    );

    return approvedPaths
      .map((path) => (isDirectMediaUrl(path) ? path : buildPublicBucketUrl(path)))
      .filter((url): url is string => Boolean(url));
  });

export const getPublicHeroImageUrl = createServerFn({ method: "POST" })
  .inputValidator((input) => z.string().max(512).nullable().parse(input))
  .handler(async ({ data: requestedPath }) => {
    if (!requestedPath) return null;
    if (isDirectMediaUrl(requestedPath)) return requestedPath;
    return buildPublicBucketUrl(requestedPath);
  });
