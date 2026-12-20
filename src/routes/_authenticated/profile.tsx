import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2, User } from "lucide-react";
import { CustomerHeader } from "@/components/CustomerHeader";
import { supabase } from "@/integrations/supabase/client";
import { getErrorMessage, validatePhoneNumber } from "@/lib/units";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [{ title: "My Profile — Shiv Malhar" }, { name: "robots", content: "noindex" }],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["my-profile"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) throw new Error("Not authenticated");

      const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;
      return { user, profile };
    },
  });

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdMsg, setPwdMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (data && !initialized) {
      setFullName(data.profile?.full_name ?? "");
      setPhone(data.profile?.phone ?? "");
      setInitialized(true);
    }
  }, [data, initialized]);

  const saveProfile = useMutation({
    mutationFn: async () => {
      if (!data?.user) throw new Error("Not authenticated");
      const trimmedName = fullName.trim();
      if (!trimmedName) throw new Error("Please enter your full name.");
      if (phone.trim()) {
        const phoneErr = validatePhoneNumber(phone);
        if (phoneErr) throw new Error(phoneErr);
      }

      const { error } = await supabase.from("profiles").upsert({
        id: data.user.id,
        full_name: trimmedName,
        phone: phone.trim() || null,
        email: data.user.email ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setProfileMsg({ type: "ok", text: "Profile updated successfully." });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    },
    onError: (err) => {
      setProfileMsg({ type: "err", text: getErrorMessage(err, "Could not update profile.") });
    },
  });

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPassword.length < 8) {
      setPwdMsg({ type: "err", text: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdMsg({ type: "err", text: "Passwords do not match." });
      return;
    }
    setPwdSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPwdSaving(false);
    if (error) {
      setPwdMsg({ type: "err", text: getErrorMessage(error, "Could not update password.") });
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPwdMsg({ type: "ok", text: "Password updated successfully." });
  };

  const inputCls =
    "mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="min-h-screen bg-background">
      <CustomerHeader active="profile" />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-3xl font-semibold">My Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Keep your contact details up to date so the property owner can reach you quickly.
        </p>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setProfileMsg(null);
                saveProfile.mutate();
              }}
              className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-soft"
            >
              <div className="flex items-center gap-2">
                <User className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Personal Details</h2>
              </div>
              <div>
                <label htmlFor="p-email" className="text-sm font-medium">
                  Email
                </label>
                <input
                  id="p-email"
                  disabled
                  value={data?.user.email ?? ""}
                  className={`${inputCls} opacity-70`}
                />
              </div>
              <div>
                <label htmlFor="p-name" className="text-sm font-medium">
                  Full name
                </label>
                <input
                  id="p-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="p-phone" className="text-sm font-medium">
                  Phone number
                </label>
                <input
                  id="p-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 98765 43210"
                  className={inputCls}
                />
              </div>
              {profileMsg && (
                <p
                  className={`flex items-center gap-1.5 text-sm ${
                    profileMsg.type === "ok" ? "font-medium text-available" : "text-destructive"
                  }`}
                >
                  {profileMsg.type === "ok" && <CheckCircle2 className="h-4 w-4" />}
                  {profileMsg.text}
                </p>
              )}
              <button
                type="submit"
                disabled={saveProfile.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {saveProfile.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Save profile
              </button>
            </form>

            <form
              onSubmit={changePassword}
              className="h-fit space-y-4 rounded-3xl border border-border bg-card p-6 shadow-soft"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Password & Security</h2>
              </div>
              <div>
                <label htmlFor="p-new-pwd" className="text-sm font-medium">
                  New password (min 8 characters)
                </label>
                <input
                  id="p-new-pwd"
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
                <label htmlFor="p-confirm-pwd" className="text-sm font-medium">
                  Confirm new password
                </label>
                <input
                  id="p-confirm-pwd"
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
              {pwdMsg && (
                <p
                  className={`flex items-center gap-1.5 text-sm ${
                    pwdMsg.type === "ok" ? "font-medium text-available" : "text-destructive"
                  }`}
                >
                  {pwdMsg.type === "ok" && <CheckCircle2 className="h-4 w-4" />}
                  {pwdMsg.text}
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
        )}
      </main>
    </div>
  );
}
