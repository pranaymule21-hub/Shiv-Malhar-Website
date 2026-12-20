import { Link, useNavigate } from "@tanstack/react-router";
import { Building2, CalendarCheck, Inbox, LogOut, Menu, ShieldCheck, User, X } from "lucide-react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchCurrentUserRoles } from "@/lib/auth";

export function CustomerHeader({ active }: { active: "bookings" | "enquiries" | "profile" }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);

  const { data: roleInfo } = useQuery({
    queryKey: ["current-user-roles"],
    queryFn: fetchCurrentUserRoles,
  });

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/" });
  };

  const navLinkCls = (isActive: boolean) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
      isActive
        ? "bg-primary text-primary-foreground"
        : "text-muted-foreground hover:bg-muted hover:text-foreground"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <span className="font-heading text-lg font-semibold block leading-tight">
              Shiv Malhar
            </span>
            {roleInfo?.email && (
              <span className="hidden text-xs text-muted-foreground sm:block">
                {roleInfo.email}
              </span>
            )}
          </div>
        </Link>

        <nav className="hidden items-center gap-1.5 md:flex" aria-label="Account navigation">
          <Link to="/" className={navLinkCls(false)}>
            Browse Flats
          </Link>
          <Link to="/my-bookings" className={navLinkCls(active === "bookings")}>
            <CalendarCheck className="h-4 w-4" />
            My Bookings
          </Link>
          <Link to="/my-enquiries" className={navLinkCls(active === "enquiries")}>
            <Inbox className="h-4 w-4" />
            My Enquiries
          </Link>
          <Link to="/profile" className={navLinkCls(active === "profile")}>
            <User className="h-4 w-4" />
            Profile
          </Link>
          {roleInfo?.isAdmin && (
            <Link to="/admin" className={navLinkCls(false)}>
              <ShieldCheck className="h-4 w-4" />
              Admin
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={signOut}
            className="hidden items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-sm font-medium transition hover:bg-muted md:inline-flex"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            className="inline-flex rounded-xl border border-border p-2 text-foreground transition hover:bg-muted md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          aria-label="Mobile account navigation"
          className="border-t border-border bg-card px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            <Link to="/" onClick={() => setMenuOpen(false)} className={navLinkCls(false)}>
              Browse Flats
            </Link>
            <Link
              to="/my-bookings"
              onClick={() => setMenuOpen(false)}
              className={navLinkCls(active === "bookings")}
            >
              <CalendarCheck className="h-4 w-4" />
              My Bookings
            </Link>
            <Link
              to="/my-enquiries"
              onClick={() => setMenuOpen(false)}
              className={navLinkCls(active === "enquiries")}
            >
              <Inbox className="h-4 w-4" />
              My Enquiries
            </Link>
            <Link
              to="/profile"
              onClick={() => setMenuOpen(false)}
              className={navLinkCls(active === "profile")}
            >
              <User className="h-4 w-4" />
              Profile
            </Link>
            {roleInfo?.isAdmin && (
              <Link to="/admin" onClick={() => setMenuOpen(false)} className={navLinkCls(false)}>
                <ShieldCheck className="h-4 w-4" />
                Admin Dashboard
              </Link>
            )}
            <button
              type="button"
              onClick={signOut}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
