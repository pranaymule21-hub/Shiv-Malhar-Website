import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Inbox, Loader2 } from "lucide-react";
import { CustomerHeader } from "@/components/CustomerHeader";
import { supabase } from "@/integrations/supabase/client";
import type { EnquiryWithUnit } from "@/lib/units";

export const Route = createFileRoute("/_authenticated/my-enquiries")({
  head: () => ({
    meta: [{ title: "My Enquiries — Shiv Malhar" }, { name: "robots", content: "noindex" }],
  }),
  component: MyEnquiriesPage,
});

function EnquiryStatusBadge({ status }: { status: string }) {
  const cls =
    status === "new"
      ? "bg-maintenance text-maintenance-foreground"
      : status === "contacted"
        ? "bg-available text-available-foreground"
        : "bg-occupied text-occupied-foreground";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {status}
    </span>
  );
}

function MyEnquiriesPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-enquiries"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return [];

      const { data: rows, error } = await supabase
        .from("contact_submissions")
        .select("*, units(unit_number)")
        .eq("user_id", userData.user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (rows ?? []) as EnquiryWithUnit[];
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <CustomerHeader active="enquiries" />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">My Enquiries</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Messages and visit enquiries you sent while signed in.
            </p>
          </div>
          <Link
            to="/"
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            Browse Flats
          </Link>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-center text-sm text-destructive">
            Could not load your enquiries. Please try again.
          </div>
        ) : !data || data.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-border bg-card p-12 text-center shadow-soft">
            <Inbox className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 font-medium text-foreground">No enquiries yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Enquiries you submit while logged in will be saved here for easy follow-up.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {data.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-border bg-card p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {item.units?.unit_number
                        ? `Unit ${item.units.unit_number}`
                        : "General Enquiry"}
                    </span>
                    <EnquiryStatusBadge status={item.status} />
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize text-foreground">
                      {item.enquiry_type}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.created_at).toLocaleString("en-IN")}
                  </span>
                </div>
                {item.preferred_visit_date && (
                  <p className="mt-2 text-xs font-medium text-foreground">
                    Preferred visit date: {item.preferred_visit_date}
                  </p>
                )}
                {item.message && (
                  <p className="mt-2 text-sm text-muted-foreground">{item.message}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
