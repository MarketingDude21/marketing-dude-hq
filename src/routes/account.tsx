import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getSuiteAssistLoginUrl } from "@/lib/suiteassist-login.functions";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Account — Your Marketing Dude" },
      {
        name: "description",
        content: "Manage your profile, photos, and subscription for Your Marketing Dude.",
      },
      { property: "og:title", content: "Account — Your Marketing Dude" },
      {
        property: "og:description",
        content: "Manage your profile, photos, and subscription.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AccountPage,
});

type Profile = {
  full_name: string;
  brokerage: string;
  market_area: string;
  phone: string;
  website: string;
};

const EMPTY: Profile = {
  full_name: "",
  brokerage: "",
  market_area: "",
  phone: "",
  website: "",
};

const FIELDS: Array<[keyof Profile, string, string]> = [
  ["full_name", "Full name", "Your name"],
  ["brokerage", "Brokerage", "Your brokerage"],
  ["market_area", "Market", "City, State"],
  ["phone", "Phone", "(555) 555-5555"],
  ["website", "Website", "https://"],
];

function AccountPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState<string>("trial");

  // NEW (2026-09-24) — change-password state, per Mike: "User needs ability
  // to change password etc..." Separate from the profile form above so
  // saving your profile and changing your password are two independent
  // actions with their own status messages.
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // NEW (2026-12-10) — "Your CRM" card, the reverse half of the existing
  // Sweet Assist SSO: a one-click jump into Sweet Assist already signed in,
  // instead of the agent having to log in there separately. See
  // suiteassist-login.functions.ts for how the signed request works, and
  // claude/suiteassist-reverse-sso-spec.md for what Sweet Assist's own team
  // still needs to build before this button does anything but show the
  // "not connected yet" message below.
  const [suiteAssistBusy, setSuiteAssistBusy] = useState(false);
  const [suiteAssistError, setSuiteAssistError] = useState<string | null>(null);

  async function openSuiteAssist() {
    setSuiteAssistBusy(true);
    setSuiteAssistError(null);
    try {
      const res = await getSuiteAssistLoginUrl();
      if (res.result === "ok") {
        window.open(res.url, "_blank", "noopener,noreferrer");
      } else if (res.result === "not_enabled") {
        setSuiteAssistError("Sweet Assist single sign-on isn't connected yet — check back soon.");
      } else if (res.result === "not_found") {
        setSuiteAssistError("We couldn't find a matching Sweet Assist account for your email.");
      } else {
        setSuiteAssistError("Something went wrong opening Sweet Assist — try again in a moment.");
      }
    } catch {
      setSuiteAssistError("Something went wrong opening Sweet Assist — try again in a moment.");
    } finally {
      setSuiteAssistBusy(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase
      .from("agents")
      .select("full_name, brokerage, market_area, phone, website, subscription_status")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setProfile({
          full_name: data.full_name ?? "",
          brokerage: data.brokerage ?? "",
          market_area: data.market_area ?? "",
          phone: data.phone ?? "",
          website: data.website ?? "",
        });
        setPlan(data.subscription_status ?? "trial");
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setStatus(null);
    // Normalized 2026-09-30 per Mike's "duplicate accounts" investigation —
    // matches the same lower(trim(email)) form the signup trigger and
    // admin_allowlist lookups already use, so this can never re-introduce a
    // casing mismatch on an existing agent's row.
    const cleanEmail = user.email ? user.email.trim().toLowerCase() : null;
    const { error } = await supabase.from("agents").upsert({ id: user.id, email: cleanEmail, ...profile });
    setSaving(false);
    setStatus(error ? error.message : "Profile saved.");
  };

  // NEW (2026-09-24) — updates the signed-in user's own Supabase Auth
  // password. Uses the same `supabase.auth.updateUser` call the
  // reset-password page uses; the difference is this one runs from an
  // ordinary logged-in session (no recovery token needed) since the person
  // is already authenticated here and re-typing their current password
  // isn't required by Supabase for this call.
  const changePassword = async () => {
    setPasswordError(null);
    setPasswordStatus(null);
    if (newPassword.length < 6) {
      setPasswordError("New password needs to be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Those passwords don't match.");
      return;
    }
    setPasswordBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPasswordBusy(false);
    if (error) {
      setPasswordError(error.message);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPasswordStatus("Password updated.");
  };

  if (!loading && !user) {
    return (
      <AppShell>
        <div className="mt-16 rounded-3xl border border-border bg-glass p-8 text-center backdrop-blur-2xl">
          <h1 className="font-display text-2xl font-bold">Sign in to manage your account</h1>
          <p className="mt-2 text-sm text-muted-foreground">Your profile powers every tool in the platform.</p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-2xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30"
          >
            Go to sign in
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <h1 className="pt-2 font-display text-2xl font-bold tracking-tight">Account</h1>
      <p className="mt-1 text-sm text-muted-foreground">Your profile feeds every tool — keep it fresh.</p>

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
          <h2 className="font-display text-lg font-semibold">Profile</h2>
          <div className="mt-5 space-y-4">
            {FIELDS.map(([key, label, placeholder]) => (
              <label key={key} className="block">
                <span className="text-sm font-medium text-muted-foreground">{label}</span>
                <input
                  value={profile[key]}
                  onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))}
                  placeholder={placeholder}
                  className="mt-1.5 w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-none ring-ring transition focus:ring-2"
                />
              </label>
            ))}
            <button
              onClick={save}
              disabled={saving}
              className="rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save profile"}
            </button>
            {status && <p className="text-xs text-muted-foreground">{status}</p>}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
            <h2 className="font-display text-lg font-semibold">Subscription</h2>
            <div className="mt-4 flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
              <span className="text-sm capitalize text-foreground/70">
                {plan === "active" ? "Pro plan" : `${plan} plan`}
              </span>
              <span className="font-display text-sm font-bold">$149/mo</span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Billing management arrives with payments setup.</p>
          </div>

          <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
            <h2 className="font-display text-lg font-semibold">Your CRM</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Jump straight into Sweet Assist, already signed in with this same account.
            </p>
            <button
              onClick={openSuiteAssist}
              disabled={suiteAssistBusy}
              className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {suiteAssistBusy ? "Opening…" : "Open Sweet Assist"}
            </button>
            {suiteAssistError && <p className="mt-2 text-xs text-destructive">{suiteAssistError}</p>}
          </div>

          {/* NEW (2026-09-24) — "Password" card, per Mike: "User needs
              ability to change password etc..." Same two-field pattern as
              the reset-password page's form. */}
          <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
            <h2 className="font-display text-lg font-semibold">Password</h2>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-sm font-medium text-muted-foreground">New password</span>
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-none ring-ring transition focus:ring-2"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-muted-foreground">Confirm new password</span>
                <input
                  type="password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-none ring-ring transition focus:ring-2"
                />
              </label>
              <button
                onClick={changePassword}
                disabled={passwordBusy}
                className="rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                {passwordBusy ? "Updating…" : "Update password"}
              </button>
              {passwordError && <p className="text-xs text-destructive">{passwordError}</p>}
              {passwordStatus && <p className="text-xs text-muted-foreground">{passwordStatus}</p>}
            </div>
          </div>

          <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
            <h2 className="font-display text-lg font-semibold">Session</h2>
            <p className="mt-2 text-sm text-muted-foreground">Signed in as {user?.email ?? "…"}</p>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                navigate({ to: "/login" });
              }}
              className="mt-4 inline-block rounded-2xl border border-border bg-glass px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-secondary"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
