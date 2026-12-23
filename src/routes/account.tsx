import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getSuiteAssistLoginUrl } from "@/lib/suiteassist-login.functions";
import { getMarketingAccess, listMarketingAgents, sortAgentsByLastName } from "@/lib/marketing";
import { updateAgentAccess } from "@/lib/account-access.functions";
import { stripeAccountAccess } from "@/lib/stripe-access";
import {
  ACCESS_PLANS,
  accountLockMessage,
  type AccountAccess,
  type AccessPlan,
} from "@/lib/account-access";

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

type ClientAccessRecord = {
  id: string;
  name: string;
  email: string | null;
  access: AccountAccess;
};

type UpdateAgentAccessVariables = {
  data: {
    agentId: string;
    plan: AccessPlan;
    challengeStartedAt?: string;
  };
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
  const [account, setAccount] = useState<AccountAccess | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [clients, setClients] = useState<ClientAccessRecord[]>([]);
  const updateAccessFn = useServerFn(updateAgentAccess);
  const accessMutation = useMutation({
    mutationFn: (variables: UpdateAgentAccessVariables) => updateAccessFn(variables),
    onSuccess: (result, variables) => {
      const agentId = variables?.data.agentId;
      if (!agentId) return;
      setClients((current) => current.map((client) => (client.id === agentId ? { ...client, access: result.access } : client)));
    },
  });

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
      .select("full_name, brokerage, market_area, phone, website")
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

      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getMarketingAccess()
      .then(async (access) => {
        if (cancelled) return;
        setIsAdmin(access.role === "admin");
        if (access.role === "agent") {
          setAccount(access.account);
          return;
        }
        if (access.role !== "admin") return;
        const list = await listMarketingAgents();
        if (cancelled) return;
        setClients(
          sortAgentsByLastName(
            list.map((agent) => ({
              id: agent.id,
              name: agent.full_name ?? agent.email ?? "Unnamed client",
              email: agent.email ?? null,
              access: stripeAccountAccess(agent, agent.stripe_subscription_status ?? "none"),
            })),
          ),
        );
      })
      .catch((error) => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : "Couldn't load account access.");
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
    // Update, not upsert: clients may only change these profile fields, and
    // an upsert also rewrites `id`, which the database refuses.
    const fields = { email: cleanEmail, ...profile };
    const updated = await supabase.from("agents").update(fields).eq("id", user.id).select("id");
    let error = updated.error;
    if (!error && (updated.data?.length ?? 0) === 0) {
      // No profile row yet: create it.
      error = (await supabase.from("agents").insert({ id: user.id, ...fields })).error;
    }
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
      <AppShell allowLocked>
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
    <AppShell allowLocked>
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
          <AccessSummary account={account} isAdmin={isAdmin} />

          <section
            aria-labelledby="phone-app-instructions"
            className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl"
          >
            <h2 id="phone-app-instructions" className="font-display text-lg font-semibold">
              Put the app on your phone
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a Your Marketing Dude icon to your home screen. No app store download is needed.
            </p>

            <div className="mt-5 space-y-5">
              <section aria-labelledby="iphone-app-instructions">
                <h3 id="iphone-app-instructions" className="text-sm font-semibold text-primary">
                  iPhone or iPad
                </h3>
                <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-foreground/80">
                  <li>
                    Open <strong className="font-semibold text-foreground">Safari</strong> and go to{" "}
                    <a
                      href="https://app.yourmarketingdude.com"
                      className="font-medium text-primary underline underline-offset-2"
                    >
                      app.yourmarketingdude.com
                    </a>
                    .
                  </li>
                  <li>
                    Tap <strong className="font-semibold text-foreground">Share</strong> — the square with an arrow pointing up.
                  </li>
                  <li>
                    Scroll down and tap <strong className="font-semibold text-foreground">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="font-semibold text-foreground">Add</strong>. The Marketing Dude icon will appear on your home screen.
                  </li>
                </ol>
              </section>

              <section aria-labelledby="android-app-instructions">
                <h3 id="android-app-instructions" className="text-sm font-semibold text-primary">
                  Android phone or tablet
                </h3>
                <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-foreground/80">
                  <li>
                    Open <strong className="font-semibold text-foreground">Chrome</strong> and go to{" "}
                    <a
                      href="https://app.yourmarketingdude.com"
                      className="break-all font-medium text-primary underline underline-offset-2"
                    >
                      app.yourmarketingdude.com
                    </a>
                    .
                  </li>
                  <li>
                    Tap the <strong className="font-semibold text-foreground">three-dot menu</strong> in the top-right corner.
                  </li>
                  <li>
                    Tap <strong className="font-semibold text-foreground">Add to Home screen</strong> or{" "}
                    <strong className="font-semibold text-foreground">Install app</strong>.
                  </li>
                  <li>
                    Tap <strong className="font-semibold text-foreground">Add</strong> or{" "}
                    <strong className="font-semibold text-foreground">Install</strong> to confirm.
                  </li>
                </ol>
              </section>
            </div>

            <p className="mt-5 rounded-xl bg-secondary/60 px-4 py-3 text-xs text-muted-foreground">
              Open the new icon whenever you want to use Your Marketing Dude. An internet connection is required.
            </p>
          </section>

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

      {isAdmin && (
        <section className="mt-6 rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
          <h2 className="font-display text-lg font-semibold">Client access</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New clients are checked against Stripe automatically: any active subscription under their account email
            keeps them unlocked. Canceled or unpaid subscriptions pause access. Existing clients and Sweet Assist
            remain exempt. Use these controls for challenge dates, free access, or a manual pause.
          </p>
          {accessMutation.error instanceof Error && (
            <p className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {accessMutation.error.message}
            </p>
          )}
          {accessMutation.isSuccess && <p className="mt-4 text-sm text-primary">Client access updated.</p>}
          <div className="mt-5 space-y-3">
            {clients.map((client) => (
              <ClientAccessRow
                key={`${client.id}-${client.access.status}-${client.access.plan}-${client.access.challengeStartedAt}`}
                client={client}
                saving={accessMutation.isPending && accessMutation.variables?.data.agentId === client.id}
                onSave={(plan, challengeStartedAt) => {
                  accessMutation.mutate({
                    data:
                      plan === "challenge"
                        ? { agentId: client.id, plan, challengeStartedAt }
                        : { agentId: client.id, plan },
                  });
                }}
              />
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}

function AccessSummary({ account, isAdmin }: { account: AccountAccess | null; isAdmin: boolean }) {
  return (
    <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
      <h2 className="font-display text-lg font-semibold">Access & plan</h2>
      {account ? (
        <>
          <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-secondary px-4 py-3">
            <span className="text-sm font-medium text-foreground/80">{account.label}</span>
            {account.priceLabel && <span className="text-right font-display text-sm font-bold">{account.priceLabel}</span>}
          </div>
          {account.plan === "challenge" && account.status !== "active" && !account.locked && (
            <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
              <p className="text-sm font-semibold text-primary">
                {account.daysRemaining ?? 0} {account.daysRemaining === 1 ? "day" : "days"} remaining
              </p>
              {account.challengeEndsAt && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Access ends {new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date(account.challengeEndsAt))}.
                </p>
              )}
            </div>
          )}
          {account.locked ? (
            <p className="mt-3 text-sm text-destructive">{accountLockMessage(account)}</p>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">
              Your access is active. Plan changes are handled directly with Your Marketing Dude.
            </p>
          )}
          {account.locked && (
            <a
              href="mailto:mike@yourmarketingdude.com?subject=Activate%20my%20Your%20Marketing%20Dude%20plan"
              className="mt-4 inline-block rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Contact Mike about a plan
            </a>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          {isAdmin ? "You have team access. Manage each client's plan below." : "Loading your plan…"}
        </p>
      )}
    </div>
  );
}

function ClientAccessRow({
  client,
  saving,
  onSave,
}: {
  client: ClientAccessRecord;
  saving: boolean;
  onSave: (plan: AccessPlan, challengeStartedAt: string) => void;
}) {
  const [plan, setPlan] = useState<AccessPlan>(client.access.plan);
  const [challengeStartedAt, setChallengeStartedAt] = useState(
    client.access.challengeStartedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
  );

  return (
    <div
      data-testid={`client-access-${client.id}`}
      className="grid gap-4 rounded-2xl border border-border bg-secondary/40 p-4 lg:grid-cols-[minmax(0,1fr)_220px_180px_auto] lg:items-end"
    >
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold">{client.name}</h3>
        {client.email && <p className="truncate text-xs text-muted-foreground">{client.email}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {client.access.locked
            ? "Locked"
            : client.access.plan === "challenge"
              ? `${client.access.daysRemaining ?? 0} days remaining`
              : `${client.access.label} · active`}
        </p>
      </div>
      <label className="block">
        <span className="text-xs font-medium text-muted-foreground">Access plan</span>
        <select
          value={plan}
          onChange={(event) => setPlan(event.target.value as AccessPlan)}
          className="mt-1.5 w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-sm outline-none ring-ring focus:ring-2"
        >
          {ACCESS_PLANS.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}{option.priceLabel ? ` · ${option.priceLabel}` : ""}
            </option>
          ))}
        </select>
      </label>
      {plan === "challenge" ? (
        <label className="block">
          <span className="text-xs font-medium text-muted-foreground">Challenge start</span>
          <input
            type="date"
            required
            value={challengeStartedAt}
            onChange={(event) => setChallengeStartedAt(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-sm outline-none ring-ring focus:ring-2"
          />
        </label>
      ) : (
        <p className="pb-2 text-xs text-muted-foreground">
          {plan === "locked" ? "Locked until you choose another plan." : "No expiration while this plan stays active."}
        </p>
      )}
      <button
        type="button"
        disabled={saving || (plan === "challenge" && !challengeStartedAt)}
        onClick={() => onSave(plan, challengeStartedAt)}
        className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save access"}
      </button>
    </div>
  );
}
