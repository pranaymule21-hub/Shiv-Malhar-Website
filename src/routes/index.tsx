import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BedDouble,
  Building2,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  IndianRupee,
  Layers,
  Loader2,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Share2,
  X,
} from "lucide-react";
import { BookingModal } from "@/components/BookingModal";
import { supabase } from "@/integrations/supabase/client";
import { fetchCurrentUserRoles } from "@/lib/auth";
import { submitPublicEnquiry } from "@/lib/enquiries.functions";
import {
  fetchSettings,
  fetchUnits,
  filterAndSortUnits,
  FLOORS,
  floorLabel,
  formatINR,
  getErrorMessage,
  PROPERTY_TYPES,
  resolveMediaUrl,
  telHref,
  type Unit,
  UNIT_STATUSES,
  validatePhoneNumber,
  whatsappLink,
} from "@/lib/units";
import { isVideoPath, pickThumbnailUrl } from "@/lib/unit-photo-access";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { unit?: string } => {
    const unit = typeof search["unit"] === "string" ? search["unit"].trim() : undefined;
    return unit ? { unit } : {};
  },
  head: () => ({
    meta: [
      { title: "Shiv Malhar — Rental Flats & Rooms" },
      {
        name: "description",
        content:
          "Explore comfortable rental homes at Shiv Malhar. Browse available 1RK, 1BHK and 2BHK units with transparent rents and deposits in ₹.",
      },
      { property: "og:title", content: "Shiv Malhar — Find Your Perfect Home" },
      {
        property: "og:description",
        content:
          "Browse available rental units, see rents and security deposits, and contact the owner directly.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/images/building-hero.png" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "Available"
      ? "bg-available text-available-foreground"
      : status === "Occupied"
        ? "bg-occupied text-occupied-foreground"
        : "bg-maintenance text-maintenance-foreground";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      {status}
    </span>
  );
}

function useUnitMediaUrls(unit: Unit) {
  const urls = useMemo(
    () => unit.image_urls.map(resolveMediaUrl).filter(Boolean),
    [unit.image_urls],
  );
  return { data: urls, isLoading: false };
}

function mediaSummaryLabel(paths: readonly string[]): string | null {
  if (paths.length === 0) return null;
  const videos = paths.filter((p) => isVideoPath(p)).length;
  const photos = paths.length - videos;
  if (photos > 0 && videos > 0) {
    return `${photos} ${photos === 1 ? "photo" : "photos"} · ${videos} ${videos === 1 ? "video" : "videos"}`;
  }
  if (videos > 0) {
    return `${videos} ${videos === 1 ? "video" : "videos"}`;
  }
  return `${photos} ${photos === 1 ? "photo" : "photos"}`;
}

function UnitPhoto({
  unit,
  className,
  onClick,
}: {
  unit: Unit;
  className?: string;
  onClick?: () => void;
}) {
  const { data: urls, isLoading } = useUnitMediaUrls(unit);
  const [failedThumb, setFailedThumb] = useState(false);
  const thumb = urls && urls.length > 0 ? pickThumbnailUrl(urls) : undefined;
  const summary = mediaSummaryLabel(unit.image_urls);
  const hasVideo = unit.image_urls.some((p) => isVideoPath(p));

  useEffect(() => {
    setFailedThumb(false);
  }, [thumb]);

  return (
    <div
      className={`relative overflow-hidden bg-muted ${onClick ? "cursor-pointer" : ""} ${className ?? ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `View photos for unit ${unit.unit_number}` : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {unit.image_urls.length === 0 ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted-foreground/50">
          <Building2 className="h-10 w-10" />
          <span className="text-[11px] font-medium">No photos added yet</span>
        </div>
      ) : isLoading ? (
        <div className="h-full w-full animate-pulse bg-muted" />
      ) : thumb && !failedThumb ? (
        isVideoPath(thumb) ? (
          <video
            src={thumb}
            muted
            playsInline
            preload="metadata"
            onError={() => setFailedThumb(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <img
            src={thumb}
            alt={`Photo of unit ${unit.unit_number}`}
            onError={() => setFailedThumb(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        )
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted-foreground/50">
          <Building2 className="h-10 w-10" />
          <span className="text-[11px] font-medium">Media unavailable</span>
        </div>
      )}

      {summary && thumb && !failedThumb && (
        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-foreground/75 px-2.5 py-1 text-[11px] font-medium text-background backdrop-blur-xs">
          {hasVideo ? <Film className="h-3 w-3" /> : <Camera className="h-3 w-3" />}
          {summary}
        </span>
      )}
    </div>
  );
}

function UnitDetailModal({
  unit,
  phone,
  whatsapp,
  onClose,
  onEnquire,
  onBook,
}: {
  unit: Unit;
  phone: string;
  whatsapp: string;
  onClose: () => void;
  onEnquire: (unit: Unit) => void;
  onBook: (unit: Unit) => void;
}) {
  const { data: urls, isLoading } = useUnitMediaUrls(unit);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
    setFailedIndices({});
  }, [unit.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (!urls || urls.length <= 1) return;
      if (e.key === "ArrowLeft") {
        setActiveIndex((i) => (i - 1 + urls.length) % urls.length);
      } else if (e.key === "ArrowRight") {
        setActiveIndex((i) => (i + 1) % urls.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, urls]);

  const mediaUrls = urls ?? [];
  const safeIndex = mediaUrls.length > 0 ? Math.min(activeIndex, mediaUrls.length - 1) : 0;
  const activeUrl = mediaUrls[safeIndex];
  const hasPhone = phone.replace(/[^0-9]/g, "").length > 0;
  const hasWhatsapp = whatsapp.replace(/[^0-9]/g, "").length > 0;

  const copyShareLink = async () => {
    try {
      const shareUrl = `${window.location.origin}/?unit=${encodeURIComponent(unit.unit_number)}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Details for unit ${unit.unit_number}`}
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-card shadow-lift sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-muted">
          {unit.image_urls.length === 0 ? (
            <div className="flex h-52 flex-col items-center justify-center gap-2 text-muted-foreground/50">
              <Building2 className="h-12 w-12" />
              <span className="text-xs font-medium">
                No photos or videos uploaded for this unit
              </span>
            </div>
          ) : isLoading ? (
            <div className="flex h-72 items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
            </div>
          ) : activeUrl ? (
            <div className="relative">
              {failedIndices[safeIndex] ? (
                <div className="flex h-72 w-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground/60 sm:h-80">
                  <Building2 className="h-12 w-12" />
                  <span className="text-xs font-medium">Media could not be loaded</span>
                </div>
              ) : isVideoPath(activeUrl) ? (
                <video
                  key={activeUrl}
                  src={activeUrl}
                  controls
                  playsInline
                  preload="metadata"
                  onError={() => setFailedIndices((prev) => ({ ...prev, [safeIndex]: true }))}
                  className="h-72 w-full bg-black object-contain sm:h-80"
                />
              ) : (
                <img
                  src={activeUrl}
                  alt={`Unit ${unit.unit_number} photo ${safeIndex + 1}`}
                  onError={() => setFailedIndices((prev) => ({ ...prev, [safeIndex]: true }))}
                  className="h-72 w-full object-cover sm:h-80"
                />
              )}

              {mediaUrls.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous media"
                    onClick={() =>
                      setActiveIndex((i) => (i - 1 + mediaUrls.length) % mediaUrls.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-card/90 p-2 text-foreground shadow-soft transition hover:bg-card"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next media"
                    onClick={() => setActiveIndex((i) => (i + 1) % mediaUrls.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-card/90 p-2 text-foreground shadow-soft transition hover:bg-card"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <span className="absolute bottom-3 left-3 rounded-full bg-foreground/75 px-2.5 py-1 text-xs font-medium text-background">
                    {safeIndex + 1} / {mediaUrls.length}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex h-52 items-center justify-center">
              <Building2 className="h-12 w-12 text-muted-foreground/40" />
            </div>
          )}

          <div className="absolute right-4 top-4 flex items-center gap-2">
            <button
              type="button"
              onClick={copyShareLink}
              aria-label="Copy share link"
              className="inline-flex items-center gap-1.5 rounded-full bg-card/90 px-3 py-2 text-xs font-semibold text-foreground shadow-soft transition hover:bg-card"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-available" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Share"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="rounded-full bg-card/90 p-2 text-foreground shadow-soft transition hover:bg-card"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {mediaUrls.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-b border-border bg-muted/40 px-4 py-2.5">
            {mediaUrls.map((url, index) => {
              const isVideo = isVideoPath(url);
              const isActive = index === safeIndex;
              return (
                <button
                  key={url}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Show ${isVideo ? "video" : "photo"} ${index + 1}`}
                  className={`relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    isActive
                      ? "border-primary ring-2 ring-ring/40"
                      : "border-transparent opacity-75 hover:opacity-100"
                  }`}
                >
                  {isVideo ? (
                    <div className="flex h-full w-full items-center justify-center bg-foreground/90 text-background">
                      <Film className="h-5 w-5" />
                    </div>
                  ) : (
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-2xl font-semibold">Unit {unit.unit_number}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {unit.property_type} · {floorLabel(unit.floor_number)}
              </p>
            </div>
            <StatusBadge status={unit.status} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-muted p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Monthly rent
              </p>
              <p className="mt-1 text-xl font-bold text-foreground">
                {formatINR(unit.monthly_rent)}
              </p>
            </div>
            <div className="rounded-2xl bg-muted p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Security deposit
              </p>
              <p className="mt-1 text-xl font-bold text-foreground">
                {formatINR(unit.security_deposit)}
              </p>
            </div>
          </div>
          {unit.description && (
            <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
              {unit.description}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Rents and deposits shown are indicative — please confirm current pricing with the owner.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {unit.status !== "Maintenance" && (
              <button
                type="button"
                onClick={() => onBook(unit)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                <CalendarCheck className="h-4 w-4" />
                {unit.status === "Available" ? "Book / Visit" : "Schedule Visit"}
              </button>
            )}
            {hasWhatsapp && (
              <a
                href={whatsappLink(
                  whatsapp,
                  `Hi, I'm interested in unit ${unit.unit_number} (${unit.property_type}) listed at ${formatINR(unit.monthly_rent)}/month.`,
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-available px-4 py-3 text-sm font-semibold text-available-foreground transition hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
            {hasPhone && (
              <a
                href={telHref(phone)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                <Phone className="h-4 w-4" /> Call owner
              </a>
            )}
            <button
              type="button"
              onClick={() => onEnquire(unit)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              Enquire
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EnquiryModal({
  unit,
  units,
  whatsapp,
  onClose,
}: {
  unit: Unit | null;
  units: readonly Unit[];
  whatsapp: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const submitEnquiryFn = useServerFn(submitPublicEnquiry);
  const { data: roleInfo } = useQuery({
    queryKey: ["current-user-roles"],
    queryFn: fetchCurrentUserRoles,
  });
  const { data: profile } = useQuery({
    queryKey: ["my-profile-summary", roleInfo?.userId],
    queryFn: async () => {
      if (!roleInfo?.userId) return null;
      const { data } = await supabase
        .from("profiles")
        .select("full_name, phone, email")
        .eq("id", roleInfo.userId)
        .maybeSingle();
      return data;
    },
    enabled: Boolean(roleInfo?.userId),
  });

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [enquiryType, setEnquiryType] = useState<"enquiry" | "visit">("enquiry");
  const [preferredVisitDate, setPreferredVisitDate] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState<string>(unit?.id ?? "");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [prefilled, setPrefilled] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if ((profile || roleInfo) && !prefilled) {
      if (profile?.full_name) setName(profile.full_name);
      if (profile?.phone) setPhone(profile.phone);
      if (profile?.email || roleInfo?.email) setEmail(profile?.email || roleInfo?.email || "");
      setPrefilled(true);
    }
  }, [profile, roleInfo, prefilled]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const chosenUnit = useMemo(
    () => units.find((u) => u.id === selectedUnitId) ?? unit,
    [units, selectedUnitId, unit],
  );

  const submit = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      if (!trimmedName) throw new Error("Please enter your name.");
      const phoneErr = validatePhoneNumber(phone);
      if (phoneErr) throw new Error(phoneErr);

      await submitEnquiryFn({
        data: {
          name: trimmedName,
          phone: phone.trim(),
          email: email.trim(),
          message: message.trim(),
          unit_id: selectedUnitId || null,
          enquiry_type: enquiryType,
          preferred_visit_date:
            enquiryType === "visit" && preferredVisitDate ? preferredVisitDate : null,
          website,
        },
      });
    },
    onSuccess: () => {
      setValidationError(null);
      setDone(true);
      queryClient.invalidateQueries({ queryKey: ["my-enquiries"] });
    },
    onError: (err) => {
      setValidationError(
        getErrorMessage(err, "Something went wrong. Please try again or call the owner directly."),
      );
    },
  });

  const hasWhatsapp = whatsapp.replace(/[^0-9]/g, "").length > 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Contact the owner"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-6 shadow-lift sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {done ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-available" />
            <h3 className="mt-4 text-xl font-semibold">Thank you, {name.trim().split(" ")[0]}!</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Your {enquiryType === "visit" ? "visit request" : "enquiry"}
              {chosenUnit ? ` for Unit ${chosenUnit.unit_number}` : ""} has been sent. The owner
              will get back to you shortly.
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              {hasWhatsapp && (
                <a
                  href={whatsappLink(
                    whatsapp,
                    `Hi, I just sent an enquiry on the website${chosenUnit ? ` for Unit ${chosenUnit.unit_number}` : ""}. My name is ${name.trim()}.`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-available px-5 py-2.5 text-sm font-semibold text-available-foreground transition hover:opacity-90"
                >
                  <MessageCircle className="h-4 w-4" /> Message on WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl font-semibold">Contact for rent</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {chosenUnit
                    ? `Regarding unit ${chosenUnit.unit_number} (${chosenUnit.property_type})`
                    : "Send the owner a message"}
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
                onClick={() => setEnquiryType("enquiry")}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  enquiryType === "enquiry"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                General Enquiry
              </button>
              <button
                type="button"
                onClick={() => setEnquiryType("visit")}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  enquiryType === "visit"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Schedule a Visit
              </button>
            </div>
            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                setValidationError(null);
                submit.mutate();
              }}
            >
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="hidden"
              />
              <div>
                <label htmlFor="eq-name" className="text-sm font-medium">
                  Your name
                </label>
                <input
                  id="eq-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  placeholder="Full name"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="eq-phone" className="text-sm font-medium">
                    Phone number
                  </label>
                  <input
                    id="eq-phone"
                    required
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                    placeholder="e.g. 98765 43210"
                  />
                </div>
                <div>
                  <label htmlFor="eq-email" className="text-sm font-medium">
                    Email (optional)
                  </label>
                  <input
                    id="eq-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                    placeholder="you@example.com"
                  />
                </div>
              </div>
              {enquiryType === "visit" && (
                <div>
                  <label htmlFor="eq-visit-date" className="text-sm font-medium">
                    Preferred visit date
                  </label>
                  <input
                    id="eq-visit-date"
                    type="date"
                    required
                    min={todayStr}
                    value={preferredVisitDate}
                    onChange={(e) => setPreferredVisitDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
              )}
              {units.length > 0 && (
                <div>
                  <label htmlFor="eq-unit" className="text-sm font-medium">
                    Interested unit (optional)
                  </label>
                  <select
                    id="eq-unit"
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">General enquiry</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        Unit {u.unit_number} — {u.property_type} ({formatINR(u.monthly_rent)}/mo ·{" "}
                        {u.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="eq-msg" className="text-sm font-medium">
                  Message (optional)
                </label>
                <textarea
                  id="eq-msg"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  placeholder="When would you like to visit?"
                />
              </div>
              {validationError && <p className="text-sm text-destructive">{validationError}</p>}
              <button
                type="submit"
                disabled={submit.isPending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {enquiryType === "visit" ? "Request visit" : "Send enquiry"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function HomePage() {
  const { unit: unitQueryParam } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();

  const { data: roleInfo } = useQuery({
    queryKey: ["current-user-roles"],
    queryFn: fetchCurrentUserRoles,
  });

  const {
    data: units,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["units"],
    queryFn: fetchUnits,
  });
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: fetchSettings,
  });
  const resolvedHero = settings?.hero_image_url ? resolveMediaUrl(settings.hero_image_url) : "";
  const [heroError, setHeroError] = useState(false);

  useEffect(() => {
    setHeroError(false);
  }, [resolvedHero]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [floorFilter, setFloorFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [rentFilter, setRentFilter] = useState<string>("all");
  const [sort, setSort] = useState<string>("floor");
  const [selected, setSelected] = useState<Unit | null>(null);
  const [enquiring, setEnquiring] = useState<Unit | null>(null);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [bookingUnit, setBookingUnit] = useState<Unit | null>(null);

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    setMobileMenuOpen(false);
  };

  // Open unit modal automatically if ?unit=202 is in URL
  useEffect(() => {
    if (!unitQueryParam || !units || units.length === 0) return;
    const match = units.find((u) => u.unit_number.toLowerCase() === unitQueryParam.toLowerCase());
    if (match) {
      setSelected(match);
    }
  }, [unitQueryParam, units]);

  const openUnitDetails = (unit: Unit) => {
    setSelected(unit);
    navigate({ search: { unit: unit.unit_number }, replace: true });
  };

  const closeUnitDetails = () => {
    setSelected(null);
    if (unitQueryParam) {
      navigate({ search: {}, replace: true });
    }
  };

  const stats = useMemo(() => {
    const all = units ?? [];
    return {
      total: all.length,
      available: all.filter((u) => u.status === "Available").length,
      occupied: all.filter((u) => u.status === "Occupied").length,
      maintenance: all.filter((u) => u.status === "Maintenance").length,
    };
  }, [units]);

  const availableTypesSummary = useMemo(() => {
    const all = units ?? [];
    if (all.length === 0) return "1RK, 1BHK and 2BHK";
    const order = PROPERTY_TYPES as readonly string[];
    const present = Array.from(new Set(all.map((u) => u.property_type))).sort(
      (a, b) => order.indexOf(a) - order.indexOf(b),
    );
    if (present.length === 1) return present[0]!;
    if (present.length === 2) return `${present[0]} and ${present[1]}`;
    return `${present.slice(0, -1).join(", ")} and ${present.at(-1)}`;
  }, [units]);

  const filtered = useMemo(
    () =>
      filterAndSortUnits(units ?? [], {
        showAll,
        search: searchQuery,
        floorFilter,
        typeFilter,
        statusFilter,
        rentFilter,
        sort,
      }),
    [units, showAll, searchQuery, floorFilter, typeFilter, statusFilter, rentFilter, sort],
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    floorFilter !== "all" ||
    typeFilter !== "all" ||
    statusFilter !== "all" ||
    rentFilter !== "all" ||
    sort !== "floor";

  const clearFilters = () => {
    setSearchQuery("");
    setFloorFilter("all");
    setTypeFilter("all");
    setStatusFilter("all");
    setRentFilter("all");
    setSort("floor");
  };

  const buildingName = settings?.building_name ?? "Shiv Malhar";
  const heroUrl = !heroError && resolvedHero ? resolvedHero : "/images/building-hero.png";
  const ownerPhone = settings?.owner_phone ?? "";
  const whatsappNumber = settings?.whatsapp_number ?? "";
  const hasPhone = ownerPhone.replace(/[^0-9]/g, "").length > 0;
  const hasWhatsapp = whatsappNumber.replace(/[^0-9]/g, "").length > 0;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const selectCls =
    "rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Building2 className="h-5 w-5" />
            </span>
            <span className="font-heading text-lg font-semibold">{buildingName}</span>
          </a>
          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <a href="#top" className="transition hover:text-foreground">
              Home
            </a>
            <a href="#available-flats" className="transition hover:text-foreground">
              Flats
            </a>
            <a href="#about" className="transition hover:text-foreground">
              About
            </a>
            <a href="#contact" className="transition hover:text-foreground">
              Contact
            </a>
          </nav>
          <div className="flex items-center gap-2">
            {roleInfo ? (
              <>
                {roleInfo.isAdmin ? (
                  <Link
                    to="/admin"
                    className="hidden rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted sm:inline-flex"
                  >
                    Admin Dashboard
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/my-bookings"
                      className="hidden rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted sm:inline-flex"
                    >
                      My Bookings
                    </Link>
                    <Link
                      to="/profile"
                      className="hidden rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted md:inline-flex"
                    >
                      Profile
                    </Link>
                  </>
                )}
                <button
                  type="button"
                  onClick={signOut}
                  className="hidden rounded-xl border border-border px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="hidden rounded-xl border border-border px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted sm:inline-flex"
              >
                Sign in / Register
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex rounded-xl border border-border p-2 text-foreground transition hover:bg-muted md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-border bg-card px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => scrollToSection("top")}
                className="rounded-xl px-3 py-2.5 text-left text-foreground hover:bg-muted"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("available-flats")}
                className="rounded-xl px-3 py-2.5 text-left text-foreground hover:bg-muted"
              >
                Available Flats
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("about")}
                className="rounded-xl px-3 py-2.5 text-left text-foreground hover:bg-muted"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("contact")}
                className="rounded-xl px-3 py-2.5 text-left text-foreground hover:bg-muted"
              >
                Contact
              </button>
              {roleInfo ? (
                <>
                  {roleInfo.isAdmin ? (
                    <Link
                      to="/admin"
                      onClick={() => setMobileMenuOpen(false)}
                      className="mt-1 rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-foreground hover:bg-muted"
                    >
                      Admin Dashboard
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/my-bookings"
                        onClick={() => setMobileMenuOpen(false)}
                        className="mt-1 rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-foreground hover:bg-muted"
                      >
                        My Bookings
                      </Link>
                      <Link
                        to="/my-enquiries"
                        onClick={() => setMobileMenuOpen(false)}
                        className="rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-foreground hover:bg-muted"
                      >
                        My Enquiries
                      </Link>
                      <Link
                        to="/profile"
                        onClick={() => setMobileMenuOpen(false)}
                        className="rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-foreground hover:bg-muted"
                      >
                        My Profile
                      </Link>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={signOut}
                    className="rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-muted-foreground hover:bg-muted"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <Link
                  to="/auth"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 rounded-xl border border-border px-3 py-2.5 text-center font-semibold text-foreground hover:bg-muted"
                >
                  Sign in / Register
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>

      {/* Hero */}
      <section id="top" className="relative">
        <div className="relative h-[70vh] min-h-[480px] w-full overflow-hidden">
          <img
            src={heroUrl}
            alt={`${buildingName} apartment building`}
            onError={() => setHeroError(true)}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-foreground/75 via-foreground/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-16">
            <div className="animate-fade-up max-w-2xl">
              <h1 className="text-4xl font-semibold leading-tight text-background sm:text-5xl">
                Find Your Perfect Home
              </h1>
              <p className="mt-3 text-lg text-background/90">
                Explore comfortable rental homes at {buildingName} and connect directly with the
                owner.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => scrollToSection("available-flats")}
                  className="inline-flex items-center gap-2 rounded-xl bg-background px-6 py-3.5 text-sm font-semibold text-foreground shadow-lift transition hover:opacity-90"
                >
                  View Available Flats
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEnquiring(null);
                    setEnquiryOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-background/40 bg-foreground/35 px-6 py-3.5 text-sm font-semibold text-background backdrop-blur-xs transition hover:bg-foreground/50"
                >
                  Contact Owner
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="relative z-10 mx-auto -mt-10 max-w-4xl px-4">
          <div
            className={`grid gap-3 rounded-3xl border border-border bg-card p-5 shadow-lift ${
              stats.maintenance > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
            }`}
          >
            <div className="text-center">
              <p className="text-3xl font-bold text-foreground">{stats.total}</p>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total units
              </p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-available">{stats.available}</p>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Available
              </p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-occupied">{stats.occupied}</p>
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Occupied
              </p>
            </div>
            {stats.maintenance > 0 && (
              <div className="text-center">
                <p className="text-3xl font-bold text-maintenance">{stats.maintenance}</p>
                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Maintenance
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Flats */}
      <section id="available-flats" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-semibold">
              {showAll ? "All Building Units" : "Available Flats"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {showAll ? "Showing all units" : "Showing only available units"} — {filtered.length}{" "}
              {filtered.length === 1 ? "unit" : "units"} found
            </p>
          </div>

          <div
            role="group"
            aria-label="Unit availability view"
            className="inline-flex rounded-xl border border-border bg-card p-1 shadow-soft"
          >
            <button
              type="button"
              onClick={() => {
                setShowAll(false);
                setStatusFilter("all");
              }}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                !showAll
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Available ({stats.available})
            </button>
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                showAll
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All units ({stats.total})
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search unit number, type…"
              aria-label="Search units"
              className="w-full rounded-xl border border-input bg-card py-2 pl-9 pr-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <select
            aria-label="Filter by floor"
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className={selectCls}
          >
            <option value="all">All floors</option>
            {FLOORS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className={selectCls}
          >
            <option value="all">All types</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by rent range"
            value={rentFilter}
            onChange={(e) => setRentFilter(e.target.value)}
            className={selectCls}
          >
            <option value="all">Any rent</option>
            <option value="under-7000">Under ₹7,000</option>
            <option value="7000-11000">₹7,000 – ₹11,000</option>
            <option value="above-11000">Above ₹11,000</option>
          </select>
          {showAll && (
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={selectCls}
            >
              <option value="all">Any status</option>
              {UNIT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Sort units"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className={selectCls}
          >
            <option value="floor">Sort: Floor</option>
            <option value="rent-asc">Rent: low to high</option>
            <option value="rent-desc">Rent: high to low</option>
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl border border-border px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Grid */}
        {isLoading ? (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft"
              >
                <div className="h-44 w-full animate-pulse bg-muted" />
                <div className="space-y-3 p-5">
                  <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-14 w-full animate-pulse rounded-xl bg-muted" />
                  <div className="h-10 w-full animate-pulse rounded-xl bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="mt-8 rounded-2xl border border-border bg-card p-8 text-center">
            <p className="text-sm text-muted-foreground">
              We couldn't load the flats right now. Please try again.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-4 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            >
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-border bg-card p-12 text-center">
            <BedDouble className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 font-medium text-foreground">No units match your filters</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {!showAll && stats.total > stats.available
                ? "Try viewing all building units or clearing your filters."
                : "Try clearing a filter or check back soon."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground transition hover:bg-muted"
                >
                  Clear filters
                </button>
              )}
              {!showAll && stats.total > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  View all {stats.total} units
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((unit) => (
              <article
                key={unit.id}
                className="group flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-soft transition hover:shadow-lift"
              >
                <UnitPhoto
                  unit={unit}
                  className="h-44 w-full"
                  onClick={() => openUnitDetails(unit)}
                />
                <div className="flex flex-1 flex-col justify-between space-y-3 p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-semibold">Unit {unit.unit_number}</h3>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Layers className="h-3.5 w-3.5" /> {floorLabel(unit.floor_number)} ·{" "}
                          {unit.property_type}
                        </p>
                      </div>
                      <StatusBadge status={unit.status} />
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-muted px-3.5 py-2.5">
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Rent / month
                        </p>
                        <p className="flex items-center text-base font-bold text-foreground">
                          {formatINR(unit.monthly_rent)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Deposit
                        </p>
                        <p className="text-sm font-semibold text-foreground">
                          {formatINR(unit.security_deposit)}
                        </p>
                      </div>
                    </div>
                    {unit.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {unit.description}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openUnitDetails(unit)}
                      className="flex-1 rounded-xl border border-border px-3 py-2.5 text-sm font-semibold text-foreground transition hover:bg-muted"
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEnquiring(unit);
                        setEnquiryOpen(true);
                      }}
                      className="flex-1 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                    >
                      Contact for Rent
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* About */}
      <section id="about" className="border-y border-border bg-card scroll-mt-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:grid-cols-2 md:items-center">
          <div>
            <h2 className="text-3xl font-semibold">About {buildingName}</h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              A well-maintained residential building
              {settings?.address ? ` at ${settings.address}` : ""}, offering{" "}
              {stats.total > 0 ? `${stats.total} rental units` : "comfortable rental homes"} — from
              compact {availableTypesSummary} flats for working professionals and families. Every
              unit is looked after directly by the owner, so you always know who to call.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-foreground">
              <li className="flex items-center gap-2.5">
                <BedDouble className="h-4 w-4 text-available" /> {availableTypesSummary} options
                across multiple floors
              </li>
              <li className="flex items-center gap-2.5">
                <IndianRupee className="h-4 w-4 text-available" /> Transparent rents and security
                deposits
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-available" /> Direct contact with the owner — no
                brokers
              </li>
            </ul>
          </div>
          <img
            src={heroUrl}
            alt={`${buildingName} exterior`}
            onError={() => setHeroError(true)}
            className="h-72 w-full rounded-3xl object-cover shadow-lift"
            loading="lazy"
          />
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16">
        <h2 className="text-3xl font-semibold">Get in Touch</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Interested in a unit? Reach out directly — no brokers, no fees.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {settingsLoading ? (
            [0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-3xl border border-border bg-card p-5 shadow-soft"
              />
            ))
          ) : (
            <>
              <a
                href={hasPhone ? telHref(ownerPhone) : undefined}
                aria-disabled={!hasPhone}
                className="rounded-3xl border border-border bg-card p-5 shadow-soft transition hover:shadow-lift"
              >
                <Phone className="h-5 w-5 text-primary" />
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Call the owner
                </p>
                <p className="mt-1 font-semibold text-foreground">{ownerPhone || "—"}</p>
              </a>
              <a
                href={hasWhatsapp ? whatsappLink(whatsappNumber) : undefined}
                target={hasWhatsapp ? "_blank" : undefined}
                rel={hasWhatsapp ? "noreferrer" : undefined}
                aria-disabled={!hasWhatsapp}
                className="rounded-3xl border border-border bg-card p-5 shadow-soft transition hover:shadow-lift"
              >
                <MessageCircle className="h-5 w-5 text-available" />
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  WhatsApp
                </p>
                <p className="mt-1 font-semibold text-foreground">Chat now</p>
              </a>
              <div className="rounded-3xl border border-border bg-card p-5 shadow-soft">
                <MapPin className="h-5 w-5 text-primary" />
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Address
                </p>
                <p className="mt-1 text-sm font-semibold text-foreground">
                  {settings?.address ?? "—"}
                </p>
              </div>
              <a
                href={settings?.google_maps_url || "#"}
                target={settings?.google_maps_url ? "_blank" : undefined}
                rel={settings?.google_maps_url ? "noreferrer" : undefined}
                className="rounded-3xl border border-border bg-card p-5 shadow-soft transition hover:shadow-lift"
              >
                <ExternalLink className="h-5 w-5 text-primary" />
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Directions
                </p>
                <p className="mt-1 font-semibold text-foreground">Open in Google Maps</p>
              </a>
            </>
          )}
        </div>
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => {
              setEnquiring(null);
              setEnquiryOpen(true);
            }}
            className="rounded-xl bg-primary px-8 py-3.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            Send an enquiry
          </button>
        </div>
      </section>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} {buildingName}. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            {roleInfo ? (
              <Link
                to={roleInfo.isAdmin ? "/admin" : "/my-bookings"}
                className="transition hover:text-foreground"
              >
                {roleInfo.isAdmin ? "Admin Dashboard" : "My Bookings"}
              </Link>
            ) : (
              <Link to="/auth" className="transition hover:text-foreground">
                Sign in / Owner login
              </Link>
            )}
          </div>
        </div>
      </footer>

      {selected && (
        <UnitDetailModal
          unit={selected}
          phone={ownerPhone}
          whatsapp={whatsappNumber}
          onClose={closeUnitDetails}
          onEnquire={(u) => {
            closeUnitDetails();
            setEnquiring(u);
            setEnquiryOpen(true);
          }}
          onBook={(u) => {
            closeUnitDetails();
            setBookingUnit(u);
          }}
        />
      )}
      {bookingUnit && (
        <BookingModal
          unit={bookingUnit}
          onClose={() => {
            setBookingUnit(null);
          }}
        />
      )}
      {enquiryOpen && (
        <EnquiryModal
          unit={enquiring}
          units={units ?? []}
          whatsapp={whatsappNumber}
          onClose={() => {
            setEnquiryOpen(false);
          }}
        />
      )}
    </div>
  );
}
