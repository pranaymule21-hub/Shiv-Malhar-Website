const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".m4v", ".ogg"]);

export function filterPublicUnitPhotoPaths(
  requestedPaths: readonly string[],
  publishedPaths: readonly string[],
): string[] {
  const published = new Set(publishedPaths);
  const seen = new Set<string>();

  return requestedPaths.filter((path) => {
    if (!published.has(path) || seen.has(path)) return false;
    seen.add(path);
    return true;
  });
}

export function isDirectMediaUrl(pathOrUrl: string): boolean {
  return (
    pathOrUrl.startsWith("/") || pathOrUrl.startsWith("https://") || pathOrUrl.startsWith("http://")
  );
}

export function isVideoPath(pathOrUrl: string): boolean {
  const clean = pathOrUrl.split(/[?#]/, 1)[0]?.toLowerCase() ?? "";
  const dot = clean.lastIndexOf(".");
  if (dot === -1) return false;
  return VIDEO_EXTENSIONS.has(clean.slice(dot));
}

export function pickThumbnailUrl(urls: readonly string[]): string | undefined {
  return urls.find((url) => !isVideoPath(url)) ?? urls[0];
}
