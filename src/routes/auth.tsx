import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchCurrentUserRoles, sanitizeRedirectPath } from "@/lib/auth";
import { getErrorMessage, validatePhoneNumber } from "@/lib/units";

export const Route = createFileRoute("/auth")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { mode?: "reset" | "signup"; redirect?: string } => {
    const mode =
      search["mode"] === "reset" ? "reset" : search["mode"] === "signup" ? "signup" : undefined;
    const redirect = sanitizeRedirectPath(search["redirect"]);
    return {
      ...(mode ? { mode } : {}),
      ...(redirect ? { redirect } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Account Sign In — Shiv Malhar" },
      {
        name: "description",
        content: "Sign in or register to manage your Shiv Malhar bookings, visits, and enquiries.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "signin" | "signup" | "forgot" | "reset";

function AuthPage() {
  const { mode: initialMode, redirect: redirectTo } = Route.useSearch();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>(
    initialMode === "reset" ? "reset" : initialMode === "signup" ? "signup" : "signin",
  );
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(initialMode !== "reset");

  const routeAfterAuth = async () => {
    const roles = await fetchCurrentUserRoles();
    if (!roles) return;
    if (roles.isAdmin) {
      navigate({ to: redirectTo ?? "/admin", replace: true });
    } else {
      navigate({ to: redirectTo ?? "/my-bookings", replace: true });
    }
  };

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        setCheckingSession(false);
      }
    });

    if (initialMode === "reset") {
      setCheckingSession(false);
      return () => listener.subscription.unsubscribe();
    }

    let active = true;
    fetchCurrentUserRoles().then((roles) => {
      if (!active) return;
      if (roles) {
        if (roles.isAdmin) {
          navigate({ to: redirectTo ?? "/admin", replace: true });
        } else {
          navigate({ to: redirectTo ?? "/my-bookings", replace: true });
        }
      } else {
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [initialMode, navigate, redirectTo]);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      setLoading(false);
      setError("Incorrect email or password. Please try again.");
      return;
    }
    await routeAfterAuth();
    setLoading(false);
  };

  const signUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError("Please enter your full name.");
      return;
    }
    const phoneErr = validatePhoneNumber(phone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: trimmedName,
          phone: phone.trim(),
        },
        emailRedirectTo: `${window.location.origin}/auth`,
      },
    });
    setLoading(false);

    if (signUpError) {
      setError(getErrorMessage(signUpError, "Could not create your account. Please try again."));
      return;
    }

    if (data.session) {
      await routeAfterAuth();
      return;
    }

    setNotice(
      "Account created! Please check your email inbox and click the confirmation link to sign in.",
    );
    setPassword("");
    setConfirmPassword("");
  };

  const sendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Please enter your account email address.");
      return;
    }
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/auth?mode=reset`,
    });
    setLoading(false);
    if (resetError) {
      setError(getErrorMessage(resetError, "Could not send password reset email."));
      return;
    }
    setNotice("Password reset link sent. Check your email inbox to continue.");
  };

  const updatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) {
      setError(
        getErrorMessage(updateError, "Could not update password. Please request a new reset link."),
      );
      return;
    }
    await routeAfterAuth();
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const inputCls =
    "mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-8 shadow-lift">
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Building2 className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold">
            {mode === "signin"
              ? "Welcome Back"
              : mode === "signup"
                ? "Create Account"
                : mode === "forgot"
                  ? "Reset Password"
                  : "Set New Password"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "signin"
              ? "Sign in to manage bookings, visits, or your property."
              : mode === "signup"
                ? "Register to request a flat, schedule a visit, and track status."
                : mode === "forgot"
                  ? "Enter your email to receive a password reset link."
                  : "Choose a new password for your account."}
          </p>
        </div>

        {(mode === "signin" || mode === "signup") && (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Create account
            </button>
          </div>
        )}

        {mode === "signin" && (
          <form onSubmit={signIn} className="mt-5 space-y-4">
            <div>
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-medium">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setNotice(null);
                  }}
                  className="text-xs font-medium text-muted-foreground transition hover:text-foreground"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative mt-1">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background py-2.5 pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {notice && (
              <div className="flex items-start gap-2 rounded-xl bg-available/15 p-3 text-sm text-foreground">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-available" />
                <span>{notice}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign in
            </button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={signUp} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="su-name" className="text-sm font-medium">
                Full name
              </label>
              <input
                id="su-name"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputCls}
                placeholder="Your full name"
              />
            </div>
            <div>
              <label htmlFor="su-phone" className="text-sm font-medium">
                Phone number
              </label>
              <input
                id="su-phone"
                type="tel"
                required
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
                placeholder="e.g. 98765 43210"
              />
            </div>
            <div>
              <label htmlFor="su-email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="su-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="su-password" className="text-sm font-medium">
                Password (min 8 characters)
              </label>
              <div className="relative mt-1">
                <input
                  id="su-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background py-2.5 pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="su-confirm" className="text-sm font-medium">
                Confirm password
              </label>
              <input
                id="su-confirm"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {notice && (
              <div className="flex items-start gap-2 rounded-xl bg-available/15 p-3 text-sm text-foreground">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-available" />
                <span>{notice}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Create account
            </button>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={sendResetEmail} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reset-email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {notice && (
              <div className="flex items-start gap-2 rounded-xl bg-available/15 p-3 text-sm text-foreground">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-available" />
                <span>{notice}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send reset link
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
                setNotice(null);
              }}
              className="w-full text-center text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              Back to sign in
            </button>
          </form>
        )}

        {mode === "reset" && (
          <form onSubmit={updatePassword} className="mt-6 space-y-4">
            <div>
              <label htmlFor="new-password" className="text-sm font-medium">
                New password (min 8 characters)
              </label>
              <input
                id="new-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="text-sm font-medium">
                Confirm password
              </label>
              <input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link to="/" className="transition hover:text-foreground">
            ← Back to website
          </Link>
        </p>
      </div>
    </div>
  );
}
