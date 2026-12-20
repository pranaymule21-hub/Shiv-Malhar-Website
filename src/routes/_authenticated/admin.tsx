import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarCheck,
  Camera,
  Download,
  ExternalLink,
  Film,
  Inbox,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AdminBookingsPanel } from "@/components/AdminBookingsPanel";
import { supabase } from "@/integrations/supabase/client";
import { fetchCurrentUserRoles } from "@/lib/auth";
import { fetchAdminBookings } from "@/lib/bookings";
import {
  buildEnquiriesCsv,
  ENQUIRY_STATUSES,
  type EnquiryWithUnit,
  fetchSettings,
  fetchUnits,
  FLOORS,
  floorLabel,
  formatINR,
  getErrorMessage,
  PROPERTY_TYPES,
  signPhotoMap,
  telHref,
  type Unit,
  UNIT_STATUSES,
  whatsappLink,
} from "@/lib/units";
import { isDirectMediaUrl, isVideoPath } from "@/lib/unit-photo-access";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const roles = await fetchCurrentUserRoles();
    if (!roles) {
      throw redirect({ to: "/auth" });
    }
    if (!roles.isAdmin) {
      throw redirect({ to: "/my-bookings" });
    }
  },
  head: () => ({
    meta: [{ title: "Admin Dashboard — Shiv Malhar" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

type UnitDraft = {
  unit_number: string;
  floor_number: number;
  property_type: string;
  monthly_rent: string;
  security_deposit: string;
  status: string;
  description: string;
};

const emptyDraft: UnitDraft = {
  unit_number: "",
  floor_number: 0,
  property_type: "1RK",
  monthly_rent: "",
  security_deposit: "",
  status: "Available",
  description: "",
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);
const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "Available"
      ? "bg-available text-available-foreground"
      : status === "Occupied"
        ? "bg-occupied text-occupied-foreground"
        : "bg-maintenance text-maintenance-foreground";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {status}
    </span>
  );
}

function UnitEditor({
  unit,
  onClose,
}: {
  unit: Unit | null; // null = add new
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<UnitDraft>(
    unit
      ? {
          unit_number: unit.unit_number,
          floor_number: unit.floor_number,
          property_type: unit.property_type,
          monthly_rent: String(unit.monthly_rent),
          security_deposit: String(unit.security_deposit),
          status: unit.status,
          description: unit.description ?? "",
        }
      : emptyDraft,
  );
  const [photos, setPhotos] = useState<string[]>(unit?.image_urls ?? []);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const { data: photoMap } = useQuery({
    queryKey: ["admin-photos", photos],
    queryFn: () => signPhotoMap(photos),
    enabled: photos.length > 0,
  });

  const save = useMutation({
    mutationFn: async () => {
      const rent = Number(draft.monthly_rent);
      const deposit = Number(draft.security_deposit);
      if (!draft.unit_number.trim()) throw new Error("Please enter a unit number.");
      if (!Number.isFinite(rent) || rent < 0) throw new Error("Rent must be zero or more.");
      if (!Number.isFinite(deposit) || deposit < 0)
        throw new Error("Deposit must be zero or more.");
      const payload = {
        unit_number: draft.unit_number.trim(),
        floor_number: draft.floor_number,
        property_type: draft.property_type,
        monthly_rent: rent,
        security_deposit: deposit,
        status: draft.status,
        description: draft.description.trim() || null,
        image_urls: photos,
      };
      if (unit) {
        const { error: updateErr } = await supabase.from("units").update(payload).eq("id", unit.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from("units").insert(payload);
        if (insertErr) throw insertErr;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["units"] });
      queryClient.invalidateQueries({ queryKey: ["unit-photos"] });
      onClose();
    },
    onError: (e) => setError(getErrorMessage(e, "Could not save. Please try again.")),
  });

  const uploadFiles = async (files: FileList) => {
    setUploading(true);
    setError(null);
    const uploadedPaths: string[] = [];
    const failures: string[] = [];

    for (const file of Array.from(files)) {
      const isVideo = file.type.startsWith("video/") || isVideoPath(file.name);
      if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type) && !ALLOWED_VIDEO_TYPES.has(file.type)) {
        failures.push(
          `${file.name}: unsupported format. Use JPG, PNG, WebP, GIF, MP4, WebM, or MOV.`,
        );
        continue;
      }
      const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.size > limit) {
        failures.push(`${file.name} exceeds ${isVideo ? "50 MB" : "10 MB"} limit.`);
        continue;
      }
      const path = `${unit?.id ?? "new"}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error: uploadErr } = await supabase.storage.from("unit-photos").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || undefined,
      });
      if (uploadErr) {
        failures.push(`${file.name}: ${getErrorMessage(uploadErr, "upload failed")}`);
      } else {
        uploadedPaths.push(path);
      }
    }

    setUploading(false);
    if (uploadedPaths.length > 0) {
      setPhotos((p) => [...p, ...uploadedPaths]);
    }
    if (failures.length > 0) {
      setError(failures.join(" "));
    }
  };

  const removePhoto = async (path: string) => {
    setPhotos((p) => p.filter((x) => x !== path));
    if (!isDirectMediaUrl(path)) {
      await supabase.storage.from("unit-photos").remove([path]);
    }
  };

  const movePhoto = (index: number, delta: -1 | 1) => {
    setPhotos((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const item = next[index];
      const swap = next[target];
      if (!item || !swap) return prev;
      next[index] = swap;
      next[target] = item;
      return next;
    });
  };

  const inputCls =
    "mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-6 shadow-lift sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-semibold">
            {unit ? `Edit unit ${unit.unit_number}` : "Add a new unit"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form
          className="mt-5 grid grid-cols-2 gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            save.mutate();
          }}
        >
          <div>
            <label className="text-sm font-medium" htmlFor="f-num">
              Unit number
            </label>
            <input
              id="f-num"
              required
              value={draft.unit_number}
              onChange={(e) => setDraft({ ...draft, unit_number: e.target.value })}
              className={inputCls}
              placeholder="e.g. 205"
            />
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="f-floor">
              Floor
            </label>
            <select
              id="f-floor"
              value={draft.floor_number}
              onChange={(e) => setDraft({ ...draft, floor_number: Number(e.target.value) })}
              className={inputCls}
            >
              {FLOORS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="f-type">
              Property type
            </label>
            <select
              id="f-type"
              value={draft.property_type}
              onChange={(e) => setDraft({ ...draft, property_type: e.target.value })}
              className={inputCls}
            >
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="f-status">
              Status
            </label>
            <select
              id="f-status"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
              className={inputCls}
            >
              {UNIT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="f-rent">
              Monthly rent (₹)
            </label>
            <input
              id="f-rent"
              required
              type="number"
              min="0"
              step="1"
              value={draft.monthly_rent}
              onChange={(e) => setDraft({ ...draft, monthly_rent: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="f-dep">
              Security deposit (₹)
            </label>
            <input
              id="f-dep"
              required
              type="number"
              min="0"
              step="1"
              value={draft.security_deposit}
              onChange={(e) => setDraft({ ...draft, security_deposit: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="col-span-2">
            <label className="text-sm font-medium" htmlFor="f-desc">
              Description (optional)
            </label>
            <textarea
              id="f-desc"
              rows={3}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              className={inputCls}
              placeholder="Balcony, parking, furnishing, water timing, etc."
            />
          </div>

          <div className="col-span-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Photos & Videos</p>
              <span className="text-xs text-muted-foreground">First photo is used as cover</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2.5">
              {photos.map((path, i) => {
                const url = photoMap?.[path];
                const isVideo = isVideoPath(path);
                return (
                  <div
                    key={path}
                    className="relative flex flex-col items-center rounded-xl border border-border bg-muted/40 p-1"
                  >
                    <div className="relative h-20 w-20 overflow-hidden rounded-lg bg-muted">
                      {!url ? (
                        <div className="flex h-full w-full items-center justify-center">
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      ) : isVideo ? (
                        <video
                          src={url}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={url}
                          alt={`Unit media ${i + 1}`}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {i === 0 && (
                        <span className="absolute bottom-1 left-1 rounded bg-foreground/75 px-1.5 py-0.5 text-[10px] font-semibold text-background">
                          Cover
                        </span>
                      )}
                      {isVideo && (
                        <span className="absolute right-1 bottom-1 rounded bg-foreground/75 p-0.5 text-background">
                          <Film className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={i === 0}
                        aria-label="Move earlier"
                        onClick={() => movePhoto(i, -1)}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={i === photos.length - 1}
                        aria-label="Move later"
                        onClick={() => movePhoto(i, 1)}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove media"
                      onClick={() => removePhoto(path)}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-destructive p-1 text-destructive-foreground shadow-soft"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-input text-xs text-muted-foreground transition hover:bg-muted"
              >
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <Upload className="h-5 w-5" />
                    <span>Add media</span>
                  </>
                )}
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    uploadFiles(e.target.files);
                  }
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          {error && <p className="col-span-2 text-sm text-destructive">{error}</p>}
          <div className="col-span-2 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={save.isPending || uploading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {unit ? "Save changes" : "Add unit"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SettingsPanel({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient();
  const heroInput = useRef<HTMLInputElement>(null);
  const { data: settings, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: fetchSettings,
  });

  type SettingsForm = {
    building_name: string;
    owner_phone: string;
    whatsapp_number: string;
    address: string;
    google_maps_url: string;
    hero_image_url: string;
  };

  const [form, setForm] = useState<SettingsForm>({
    building_name: "",
    owner_phone: "",
    whatsapp_number: "",
    address: "",
    google_maps_url: "",
    hero_image_url: "",
  });
  const [initialized, setInitialized] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingHero, setUploadingHero] = useState(false);

  useEffect(() => {
    if (settings && !initialized) {
      setForm({
        building_name: settings.building_name ?? "",
        owner_phone: settings.owner_phone ?? "",
        whatsapp_number: settings.whatsapp_number ?? "",
        address: settings.address ?? "",
        google_maps_url: settings.google_maps_url ?? "",
        hero_image_url: settings.hero_image_url ?? "",
      });
      setInitialized(true);
    }
  }, [settings, initialized]);

  const { data: heroPreviewMap } = useQuery({
    queryKey: ["admin-hero-preview", form.hero_image_url],
    queryFn: () => signPhotoMap([form.hero_image_url]),
    enabled: Boolean(form.hero_image_url.trim()),
  });

  const resolvedHeroPreview = form.hero_image_url.trim()
    ? heroPreviewMap?.[form.hero_image_url.trim()] || "/images/building-hero.png"
    : "/images/building-hero.png";

  const save = useMutation({
    mutationFn: async () => {
      if (!form.building_name.trim()) throw new Error("Building name is required.");
      if (!form.owner_phone.trim()) throw new Error("Owner phone is required.");
      if (!form.whatsapp_number.trim()) throw new Error("WhatsApp number is required.");
      if (!form.address.trim()) throw new Error("Property address is required.");
      const { error: saveErr } = await supabase
        .from("site_settings")
        .update({
          building_name: form.building_name.trim(),
          owner_phone: form.owner_phone.trim(),
          whatsapp_number: form.whatsapp_number.trim(),
          address: form.address.trim(),
          google_maps_url: form.google_maps_url.trim(),
          hero_image_url: form.hero_image_url.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);
      if (saveErr) throw saveErr;
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      queryClient.invalidateQueries({ queryKey: ["hero-image"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
    onError: (e) => setError(getErrorMessage(e, "Could not save settings. Please try again.")),
  });

  const uploadHeroPhoto = async (file: File) => {
    if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError("Hero photo must be JPG, PNG, WebP, AVIF, or GIF.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Hero image must be under 10 MB.");
      return;
    }
    setUploadingHero(true);
    setError(null);
    const path = `site/hero-${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { error: uploadErr } = await supabase.storage.from("unit-photos").upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });
    setUploadingHero(false);
    if (uploadErr) {
      setError(getErrorMessage(uploadErr, "Hero upload failed."));
      return;
    }
    setForm((prev) => ({ ...prev, hero_image_url: path }));
  };

  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdStatus, setPwdStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdStatus(null);
    if (newPassword.length < 8) {
      setPwdStatus({ type: "err", text: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdStatus({ type: "err", text: "Passwords do not match." });
      return;
    }
    setPwdSaving(true);
    const { error: pwdErr } = await supabase.auth.updateUser({ password: newPassword });
    setPwdSaving(false);
    if (pwdErr) {
      setPwdStatus({ type: "err", text: getErrorMessage(pwdErr, "Could not update password.") });
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPwdStatus({ type: "ok", text: "Password updated successfully." });
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const inputCls =
    "mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
      <form
        className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          save.mutate();
        }}
      >
        <h3 className="text-lg font-semibold">Building & Contact Details</h3>
        <div>
          <label className="text-sm font-medium" htmlFor="s-name">
            Building name
          </label>
          <input
            id="s-name"
            required
            disabled={!isAdmin}
            value={form.building_name}
            onChange={(e) => setForm({ ...form, building_name: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-medium" htmlFor="s-phone">
              Owner phone
            </label>
            <input
              id="s-phone"
              required
              disabled={!isAdmin}
              value={form.owner_phone}
              onChange={(e) => setForm({ ...form, owner_phone: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-sm font-medium" htmlFor="s-wa">
              WhatsApp number (with country code)
            </label>
            <input
              id="s-wa"
              required
              disabled={!isAdmin}
              value={form.whatsapp_number}
              onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
              className={inputCls}
              placeholder="919876543210"
            />
          </div>
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="s-addr">
            Property address
          </label>
          <textarea
            id="s-addr"
            rows={2}
            required
            disabled={!isAdmin}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="s-maps">
            Google Maps link
          </label>
          <input
            id="s-maps"
            type="url"
            disabled={!isAdmin}
            value={form.google_maps_url}
            onChange={(e) => setForm({ ...form, google_maps_url: e.target.value })}
            className={inputCls}
          />
        </div>

        <div className="space-y-2 rounded-2xl border border-border bg-muted/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-medium" htmlFor="s-hero">
              Hero building photo
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isAdmin || uploadingHero}
                onClick={() => heroInput.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                {uploadingHero ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload photo
              </button>
              {form.hero_image_url && (
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => setForm({ ...form, hero_image_url: "" })}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Default
                </button>
              )}
            </div>
            <input
              ref={heroInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadHeroPhoto(file);
                e.target.value = "";
              }}
            />
          </div>
          <img
            src={resolvedHeroPreview}
            alt="Hero preview"
            className="h-36 w-full rounded-xl object-cover"
          />
          <input
            id="s-hero"
            disabled={!isAdmin}
            value={form.hero_image_url}
            onChange={(e) => setForm({ ...form, hero_image_url: e.target.value })}
            className={inputCls}
            placeholder="Leave blank for default building photo, or paste https://…"
          />
        </div>

        <button
          type="submit"
          disabled={!isAdmin || save.isPending || uploadingHero}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save settings
        </button>
        {saved && <p className="text-sm font-medium text-available">Settings saved.</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>

      <form
        onSubmit={changePassword}
        className="h-fit space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold">Account Security</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Update the password for your signed-in owner account.
        </p>
        <div>
          <label className="text-sm font-medium" htmlFor="acc-new-pwd">
            New password
          </label>
          <input
            id="acc-new-pwd"
            type="password"
            minLength={8}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="acc-confirm-pwd">
            Confirm new password
          </label>
          <input
            id="acc-confirm-pwd"
            type="password"
            minLength={8}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={inputCls}
          />
        </div>
        {pwdStatus && (
          <p
            className={`text-sm ${pwdStatus.type === "ok" ? "text-available font-medium" : "text-destructive"}`}
          >
            {pwdStatus.text}
          </p>
        )}
        <button
          type="submit"
          disabled={pwdSaving}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-muted disabled:opacity-60"
        >
          {pwdSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          Update password
        </button>
      </form>
    </div>
  );
}

function SubmissionsPanel({
  data,
  isLoading,
  isError,
  isAdmin,
}: {
  data: EnquiryWithUnit[] | undefined;
  isLoading: boolean;
  isError: boolean;
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const updateEnquiryStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("contact_submissions").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setDeleteError(null);
      queryClient.invalidateQueries({ queryKey: ["submissions"] });
      queryClient.invalidateQueries({ queryKey: ["my-enquiries"] });
    },
    onError: (e) => setDeleteError(getErrorMessage(e, "Could not update enquiry status.")),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("contact_submissions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setDeleteError(null);
      setConfirmDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ["submissions"] });
    },
    onError: (e) => setDeleteError(getErrorMessage(e, "Could not delete enquiry.")),
  });

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (statusFilter !== "all") {
      list = list.filter((s) => s.status === statusFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.email?.toLowerCase().includes(q) ?? false) ||
        (s.message?.toLowerCase().includes(q) ?? false) ||
        (s.units?.unit_number.toLowerCase().includes(q) ?? false),
    );
  }, [data, search, statusFilter]);

  const exportCsv = () => {
    if (!filtered.length) return;
    const csv = buildEnquiriesCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shiv-malhar-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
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
        Could not load enquiries. Make sure your account has admin permissions.
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-12 text-center">
        <Inbox className="mx-auto h-10 w-10 text-muted-foreground/50" />
        <p className="mt-3 font-medium">No enquiries yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Messages from the website contact form will appear here.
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
              placeholder="Search by name, phone, unit…"
              aria-label="Search enquiries"
              className="w-full rounded-xl border border-input bg-card py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter enquiries by status"
            className="rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">All statuses</option>
            {ENQUIRY_STATUSES.map((st) => (
              <option key={st} value={st} className="capitalize">
                {st}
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

      {deleteError && <p className="text-sm text-destructive">{deleteError}</p>}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No enquiries match your search.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const unitLabel = s.units?.unit_number ? `Unit ${s.units.unit_number}` : null;
            const waUrl = whatsappLink(
              s.phone,
              `Hi ${s.name}, thank you for enquiring about ${unitLabel ?? "Shiv Malhar"}.`,
            );
            const isConfirming = confirmDeleteId === s.id;
            return (
              <div
                key={s.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-soft"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-foreground">{s.name}</p>
                    <span className="text-sm text-muted-foreground">{s.phone}</span>
                    {s.email && <span className="text-xs text-muted-foreground">{s.email}</span>}
                    {unitLabel && (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                        {unitLabel}
                      </span>
                    )}
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize text-muted-foreground">
                      {s.enquiry_type}
                    </span>
                  </div>
                  {s.preferred_visit_date && (
                    <p className="mt-1 text-xs font-medium text-foreground">
                      Preferred visit: {s.preferred_visit_date}
                    </p>
                  )}
                  {s.message && <p className="mt-1.5 text-sm text-muted-foreground">{s.message}</p>}
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {new Date(s.created_at).toLocaleString("en-IN")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Status for enquiry from ${s.name}`}
                    disabled={!isAdmin || updateEnquiryStatus.isPending}
                    value={s.status}
                    onChange={(e) =>
                      updateEnquiryStatus.mutate({ id: s.id, status: e.target.value })
                    }
                    className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs font-medium capitalize outline-none focus:ring-2 focus:ring-ring"
                  >
                    {ENQUIRY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <a
                    href={telHref(s.phone)}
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
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!isAdmin || del.isPending}
                        onClick={() => del.mutate(s.id)}
                        className="rounded-lg bg-destructive px-2.5 py-1.5 text-xs font-semibold text-destructive-foreground"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-border px-2 py-1.5 text-xs font-medium hover:bg-muted"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => setConfirmDeleteId(s.id)}
                      aria-label="Delete enquiry"
                      className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-destructive disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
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

function AdminPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user;
    },
  });

  const { data: units, isLoading } = useQuery({ queryKey: ["units"], queryFn: fetchUnits });
  const { data: roleData } = useQuery({
    queryKey: ["my-roles"],
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role");
      return data ?? [];
    },
  });
  const isAdmin = roleData?.some((r) => r.role === "admin") ?? false;

  const {
    data: submissions,
    isLoading: submissionsLoading,
    isError: submissionsError,
  } = useQuery({
    queryKey: ["submissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contact_submissions")
        .select("*, units(unit_number)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as EnquiryWithUnit[];
    },
    enabled: isAdmin,
  });

  const {
    data: bookings,
    isLoading: bookingsLoading,
    isError: bookingsError,
  } = useQuery({
    queryKey: ["admin-bookings"],
    queryFn: fetchAdminBookings,
    enabled: isAdmin,
  });

  const [tab, setTab] = useState<"units" | "bookings" | "enquiries" | "settings">("units");
  const [search, setSearch] = useState("");
  const [floorFilter, setFloorFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState<Unit | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Unit | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const all = units ?? [];
    return {
      total: all.length,
      available: all.filter((u) => u.status === "Available").length,
      occupied: all.filter((u) => u.status === "Occupied").length,
      maintenance: all.filter((u) => u.status === "Maintenance").length,
    };
  }, [units]);

  const filtered = useMemo(() => {
    let list = units ?? [];
    if (floorFilter !== "all") list = list.filter((u) => u.floor_number === Number(floorFilter));
    if (statusFilter !== "all") list = list.filter((u) => u.status === statusFilter);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (u) =>
          u.unit_number.toLowerCase().includes(q) ||
          u.property_type.toLowerCase().includes(q) ||
          (u.description?.toLowerCase().includes(q) ?? false),
      );
    }
    return list;
  }, [units, search, floorFilter, statusFilter]);

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("units").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (e) => setActionError(getErrorMessage(e, "Could not update unit status.")),
  });

  const deleteUnit = useMutation({
    mutationFn: async (unitToDelete: Unit) => {
      const { error } = await supabase.from("units").delete().eq("id", unitToDelete.id);
      if (error) throw error;
      const storagePaths = unitToDelete.image_urls.filter((p) => !isDirectMediaUrl(p));
      if (storagePaths.length > 0) {
        await supabase.storage.from("unit-photos").remove(storagePaths);
      }
    },
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["units"] });
      setDeleting(null);
    },
    onError: (e) => {
      setDeleting(null);
      setActionError(getErrorMessage(e, "Could not delete unit."));
    },
  });

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/" });
  };

  const pendingBookingsCount = (bookings ?? []).filter((b) => b.status === "pending").length;

  const tabs = [
    { id: "units" as const, label: "Units", icon: LayoutGrid, count: units?.length },
    {
      id: "bookings" as const,
      label: "Bookings",
      icon: CalendarCheck,
      count: pendingBookingsCount || bookings?.length,
    },
    { id: "enquiries" as const, label: "Enquiries", icon: Inbox, count: submissions?.length },
    { id: "settings" as const, label: "Settings", icon: Settings2 },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <span className="font-heading text-lg font-semibold block leading-tight">
                Admin Dashboard
              </span>
              {user?.email && (
                <span className="hidden text-xs text-muted-foreground sm:block">{user.email}</span>
              )}
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium transition hover:bg-muted"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden sm:inline">View site</span>
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm font-medium transition hover:bg-muted"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        {!isAdmin && roleData && (
          <div className="mb-6 rounded-2xl border border-maintenance/40 bg-maintenance/20 p-4 text-sm text-foreground">
            Your account does not have the admin role yet, so editing is disabled. Ask the site
            owner to grant you the admin role.
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Total units", value: stats.total, cls: "text-foreground" },
            { label: "Available", value: stats.available, cls: "text-available" },
            { label: "Occupied", value: stats.occupied, cls: "text-occupied" },
            { label: "Maintenance", value: stats.maintenance, cls: "text-maintenance" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-border bg-card p-4 shadow-soft">
              <p className={`text-2xl font-bold ${s.cls}`}>{s.value}</p>
              <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {s.label}
              </p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="mt-8 flex flex-wrap gap-1 rounded-2xl border border-border bg-card p-1 sm:flex-nowrap"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-w-[120px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                tab === t.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <t.icon className="h-4 w-4" />
              <span>{t.label}</span>
              {typeof t.count === "number" && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    tab === t.id
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {tab === "units" && (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-48 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by unit number, type, or notes…"
                    aria-label="Search units"
                    className="w-full rounded-xl border border-input bg-card py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                <select
                  value={floorFilter}
                  onChange={(e) => setFloorFilter(e.target.value)}
                  aria-label="Filter by floor"
                  className="rounded-xl border border-input bg-card px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All floors</option>
                  {FLOORS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="rounded-xl border border-input bg-card px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All statuses</option>
                  {UNIT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  disabled={!isAdmin}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Add unit
                </button>
              </div>

              {actionError && (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
                  <span>{actionError}</span>
                  <button
                    type="button"
                    onClick={() => setActionError(null)}
                    aria-label="Dismiss error"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {isLoading ? (
                <div className="flex justify-center py-16">
                  <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="mt-6 rounded-2xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">
                  No units match your search.
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="px-4 py-3 font-medium">Unit</th>
                        <th className="px-4 py-3 font-medium">Floor</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Rent</th>
                        <th className="px-4 py-3 font-medium">Deposit</th>
                        <th className="px-4 py-3 font-medium">Media</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((u) => {
                        const videos = u.image_urls.filter((p) => isVideoPath(p)).length;
                        const photos = u.image_urls.length - videos;
                        return (
                          <tr
                            key={u.id}
                            className="border-b border-border/60 last:border-0 hover:bg-muted/30"
                          >
                            <td className="px-4 py-3 font-semibold">{u.unit_number}</td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {floorLabel(u.floor_number)}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">{u.property_type}</td>
                            <td className="px-4 py-3">{formatINR(u.monthly_rent)}</td>
                            <td className="px-4 py-3">{formatINR(u.security_deposit)}</td>
                            <td className="px-4 py-3">
                              {u.image_urls.length === 0 ? (
                                <span className="text-xs text-muted-foreground/60">None</span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                  {photos > 0 && (
                                    <span className="inline-flex items-center gap-1">
                                      <Camera className="h-3.5 w-3.5" /> {photos}
                                    </span>
                                  )}
                                  {videos > 0 && (
                                    <span className="inline-flex items-center gap-1">
                                      <Film className="h-3.5 w-3.5" /> {videos}
                                    </span>
                                  )}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={u.status} />
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <select
                                  aria-label={`Change status for unit ${u.unit_number}`}
                                  disabled={!isAdmin || setStatus.isPending}
                                  value={u.status}
                                  onChange={(e) =>
                                    setStatus.mutate({ id: u.id, status: e.target.value })
                                  }
                                  className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                                >
                                  {UNIT_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => setEditing(u)}
                                  disabled={!isAdmin}
                                  aria-label={`Edit unit ${u.unit_number}`}
                                  className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleting(u)}
                                  disabled={!isAdmin}
                                  aria-label={`Delete unit ${u.unit_number}`}
                                  className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-destructive disabled:opacity-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {tab === "bookings" && (
            <AdminBookingsPanel
              data={bookings}
              isLoading={bookingsLoading}
              isError={bookingsError}
              isAdmin={isAdmin}
              adminUserId={user?.id}
            />
          )}
          {tab === "enquiries" && (
            <SubmissionsPanel
              data={submissions}
              isLoading={submissionsLoading}
              isError={submissionsError}
              isAdmin={isAdmin}
            />
          )}
          {tab === "settings" && <SettingsPanel isAdmin={isAdmin} />}
        </div>
      </main>

      {(editing || adding) && (
        <UnitEditor
          unit={editing}
          onClose={() => {
            setEditing(null);
            setAdding(false);
          }}
        />
      )}

      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
          onClick={() => setDeleting(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-card p-6 shadow-lift"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold">Delete unit {deleting.unit_number}?</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This permanently removes the unit and its photos from the website. This cannot be
              undone.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="flex-1 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteUnit.mutate(deleting)}
                disabled={deleteUnit.isPending}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-60"
              >
                {deleteUnit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
