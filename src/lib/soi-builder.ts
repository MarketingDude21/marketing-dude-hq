import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callClaude } from "@/lib/marketing";
import { assertActiveAccount } from "@/lib/account-access.server";
import { moveQualifiedContactsToIncomplete } from "@/lib/soi-incomplete-rule.server";
import {
  PRIMARY_REVIEW_LISTS,
  buildMissingAddressCsv,
  emailMatchKey,
  hasMailingAddress,
  isPrimaryReviewSurvivor,
  phoneMatchKey,
} from "@/lib/soi-review";

// ============================================================================
// Build My Database / SOI Builder — native integration
//
// This talks to a SEPARATE Supabase project ("SOI Builder", not the one this
// dashboard itself runs on) that already has a fully working, live,
// battle-tested backend: 5 Edge Functions (process-upload, export-lists,
// upload-file, delete-upload, invite-client) doing all the real contact
// segmentation logic. None of that logic is touched, reimplemented, or
// changed here — this file only adds a way to reach it from inside the
// dashboard a user is already logged into, so there's no second login.
//
// Identity bridge: SOI Builder has its own separate Supabase Auth users
// (its `clients`/`team_members`/`client_access` tables key off THOSE users'
// ids, not this dashboard's). There is no shared user id or email column to
// join on directly, so the bridge is: take the dashboard user's email
// (from their verified JWT claims) and look up a matching user over in SOI
// Builder's own auth system via the admin API. If found, `team_members` or
// `client_access` tells us their role there exactly as it always did — this
// doesn't loosen or change SOI Builder's own access rules at all, it just
// resolves them automatically instead of asking the person to log in twice.
//
// Requires two secrets added in Lovable Cloud -> Secrets (server-only,
// never sent to the browser):
//   SOI_SUPABASE_URL                  = https://xoqrupoygkhkpobeekjz.supabase.co
//   SOI_SUPABASE_SERVICE_ROLE_KEY     = (the service_role key from that
//                                        project's Settings -> API)
//
// Auto-provisioning: the first time someone with no existing team_members or
// client_access row opens Build My Database, provisionSoiClient() creates a
// SOI Builder client for them automatically (see below) - signing into the
// dashboard IS the onboarding step now, no separate manual "invite client"
// action needed for a normal client. IMPORTANT: this treats anyone unknown
// to SOI Builder as a new CLIENT. If Mike ever adds a new team member, add
// their team_members row in SOI Builder first (Supabase Studio) BEFORE they
// ever open Build My Database in the dashboard, or they'll be auto-enrolled
// as a client instead.
// ============================================================================

// Cached across calls within the same server process/isolate (same pattern
// as the main dashboard's own supabaseAdmin in client.server.ts) — added
// 2026-11-25 as part of the "too many connections issued to the database"
// hotfix. Before this, every single call on this page created a BRAND NEW
// client, and after the challenge-onboarding step-gating change this file's
// agentHasSoiUpload started getting called on nearly every page view across
// the whole app (via getOnboardingProgress), not just when someone was
// actually on Build My Database — a sharp, sustained jump in concurrent
// connections to this SEPARATE Supabase project. Reusing one client doesn't
// change behavior at all, it just stops multiplying connections for no
// reason. See AppShell.tsx's OnboardingProgressContext for the other half of
// this fix (cutting the actual number of calls, not just their cost).
let _soiAdminClient: SupabaseClient | null = null;

function getSoiAdminClient(): SupabaseClient {
  if (_soiAdminClient) return _soiAdminClient;
  const url = process.env["SOI_SUPABASE_URL"];
  const serviceKey = process.env["SOI_SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceKey) {
    throw new Error(
      "Build My Database isn't connected yet — add SOI_SUPABASE_URL and SOI_SUPABASE_SERVICE_ROLE_KEY in Lovable Cloud -> Secrets.",
    );
  }
  _soiAdminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _soiAdminClient;
}

export type SoiAccess = { role: "team" } | { role: "client"; clientId: string; clientName: string } | { role: "none" };

// Resolves the currently logged-in dashboard user's role in SOI Builder by
// email. Nothing here bypasses SOI Builder's own access rules - it just
// looks up the same team_members / client_access rows the old separate
// login screen would have checked after a manual sign-in.
async function resolveAccessForEmail(admin: SupabaseClient, email: string): Promise<SoiAccess> {
  const cleanEmail = email.toLowerCase().trim();

  // SOI Builder's own auth.users - separate account system from this
  // dashboard's. Paginated in case the account list ever grows past a
  // single page; team + clients combined are unlikely to exceed a few
  // pages, but this is cheap insurance against silently missing someone.
  let matchedUserId: string | undefined;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const found = data.users.find((u) => (u.email ?? "").toLowerCase() === cleanEmail);
    if (found) {
      matchedUserId = found.id;
      break;
    }
    if (data.users.length < 1000) break;
  }

  if (!matchedUserId) return { role: "none" };

  const { data: teamRow } = await admin
    .from("team_members")
    .select("user_id")
    .eq("user_id", matchedUserId)
    .maybeSingle();
  if (teamRow) return { role: "team" };

  const { data: accessRow } = await admin
    .from("client_access")
    .select("client_id")
    .eq("user_id", matchedUserId)
    .maybeSingle();
  if (accessRow) {
    const { data: clientRow } = await admin.from("clients").select("name").eq("id", accessRow.client_id).maybeSingle();
    return { role: "client", clientId: accessRow.client_id, clientName: clientRow?.name ?? "Your database" };
  }

  return { role: "none" };
}

export const getSoiAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SoiAccess> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    if (!email) return { role: "none" };
    const admin = getSoiAdminClient();
    const access = await resolveAccessForEmail(admin, email);
    if (access.role === "client") await assertActiveAccount(context.userId);
    return access;
  });

// Added 2026-11-25 for the challenge onboarding gate (Step 3 — Build Your
// Database): marketing.ts needs a cheap "has this agent ever uploaded
// anything here" signal to decide whether Create My Monthly Content and
// Individual Content unlock, per Mike: "any file ever uploaded" counts as
// done — not file-processed, not contacts-extracted, just uploaded. Reuses
// the exact same email-based access resolution every other function in this
// file already goes through, rather than re-deriving a client id some other
// way. Someone who's never opened Build My Database at all has no
// client_access row yet (provisionSoiClient only creates one the first time
// they visit) — that's role "none" below, correctly read as zero uploads.
export async function agentHasSoiUpload(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const admin = getSoiAdminClient();
  const access = await resolveAccessForEmail(admin, email);
  if (access.role !== "client") return false;
  const { data, error } = await admin.from("uploads").select("id").eq("client_id", access.clientId).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

function randomSoiPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 24; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// Auto-provisions a brand-new SOI Builder client the moment someone who
// isn't already a team member or client there opens Build My Database.
// Previously a team member had to run the old app's "invite client" flow by
// hand, one person at a time, before that person could see anything here.
// Mike's requirement: signing into the unified dashboard IS the client
// onboarding now, so this has to happen automatically, not as a separate
// manual step. This does the same two things invite-client always did
// (create their SOI Builder login, link it to a client record) but from a
// trusted server context on the dashboard's behalf, since the person
// arriving here is a brand-new client, not yet a team member with a bearer
// token invite-client could authenticate.
export const provisionSoiClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SoiAccess> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    if (!email) return { role: "none" };
    await assertActiveAccount(context.userId);
    const admin = getSoiAdminClient();

    // Re-check fresh, right before creating anything - never provision over
    // an existing team_members or client_access row, and safe to call more
    // than once (e.g. a page refresh mid-provisioning) without duplicating.
    const existing = await resolveAccessForEmail(admin, email);
    if (existing.role !== "none") return existing;

    const cleanEmail = email.toLowerCase().trim();

    // A friendlier client name than the raw email, pulled from this same
    // person's dashboard profile (Voice DNA's agents.full_name) when they
    // have one set - SOI Builder's own `clients` table has no email column
    // to look this up by, so there's nothing to borrow from over there.
    let clientName = cleanEmail;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: agentRow } = await supabaseAdmin
        .from("agents")
        .select("full_name")
        .eq("id", context.userId)
        .maybeSingle();
      if (agentRow?.full_name) clientName = agentRow.full_name;
    } catch {
      // Non-fatal - fall back to using the email as the client name.
    }

    const provisioned = await createSoiClientForEmail(admin, cleanEmail, clientName);
    return { role: "client", clientId: provisioned.clientId, clientName: provisioned.clientName };
  });

// Shared by provisionSoiClient (self-service, above) and
// provisionSoiClientForAgent (team-triggered, below) — creates the actual
// SOI Builder login + clients row + client_access link for `email`. Pulled
// out 2026-12-02 so the admin-triggered version doesn't have to duplicate
// this, rather than because it changed at all from what provisionSoiClient
// always did.
async function createSoiClientForEmail(
  admin: SupabaseClient,
  email: string,
  clientName: string,
): Promise<{ clientId: string; clientName: string }> {
  const cleanEmail = email.toLowerCase().trim();

  // Create their SOI Builder login. They'll never actually sign in with it
  // directly - the dashboard session (or, for the admin-triggered path, Mike
  // acting on their behalf) is what grants access now - so the password is
  // random and thrown away immediately.
  let soiUserId: string | undefined;
  const created = await admin.auth.admin.createUser({
    email: cleanEmail,
    password: randomSoiPassword(),
    email_confirm: true,
  });
  if (!created.error) {
    soiUserId = created.data.user?.id;
  } else {
    // Already exists over there under this email but somehow has neither a
    // team_members nor client_access row (the caller already checked and
    // found none) - look the account up rather than failing.
    soiUserId = (await findSoiUserIdByEmail(admin, cleanEmail)) ?? undefined;
  }
  if (!soiUserId) throw new Error(`Could not create a Build My Database account for ${cleanEmail}.`);

  const { data: clientRow, error: clientErr } = await admin
    .from("clients")
    .insert({ name: clientName })
    .select("id, name")
    .single();
  if (clientErr) throw clientErr;

  const { error: accessErr } = await admin
    .from("client_access")
    .upsert({ user_id: soiUserId, client_id: clientRow.id }, { onConflict: "user_id,client_id" });
  if (accessErr) throw accessErr;

  return { clientId: clientRow.id, clientName: clientRow.name ?? clientName };
}

// Added 2026-12-02 per Mike: "I cannot access her database when I click on
// it it doesnt show he has an account" (Pamala Spivey) — root cause, found
// live: provisionSoiClient above only ever runs for whoever is ACTUALLY
// logged into the dashboard right now, by their own real session. Picking
// an agent from the "Choose an agent"/"Start Here" pickers elsewhere in the
// app runs everything under MIKE's own login the whole time — it was never
// going to create THEIR Build My Database client record, so anyone who's
// never personally opened Build My Database under their own login is stuck
// invisible on Mike's side with no way for him to fix it himself. This is
// the team-side equivalent of provisionSoiClient: same underlying
// create-login/create-client logic (createSoiClientForEmail above), just
// triggered by a team member on someone else's behalf instead of by that
// person's own first visit. Does nothing destructive if the person already
// has a client (or team) record — just hands that back instead of making a
// second one.
export const provisionSoiClientForAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { email: string; name: string }) => data)
  .handler(async ({ context, data }): Promise<{ clientId: string; clientName: string }> => {
    const callerEmail = (context.claims as { email?: string } | undefined)?.email;
    if (!callerEmail) throw new Error("Not signed in.");
    const admin = getSoiAdminClient();
    const callerAccess = await resolveAccessForEmail(admin, callerEmail);
    if (callerAccess.role !== "team") {
      throw new Error("Only team members can set up Build My Database for someone else.");
    }

    const cleanEmail = data.email.toLowerCase().trim();
    const existing = await resolveAccessForEmail(admin, cleanEmail);
    if (existing.role === "client") return { clientId: existing.clientId, clientName: existing.clientName };
    if (existing.role === "team") {
      throw new Error(`${data.name} is already set up as a Build My Database team member, not a client.`);
    }

    const clientName = data.name.trim() || cleanEmail;
    return createSoiClientForEmail(admin, cleanEmail, clientName);
  });

// Added 2026-11-27 per Mike: "When I clicked into the start here menu on
// Puja Yagniks account it still brought me back to this screen to choose
// agent. I shiuld remain in agents account until I switch agent even
// within the start here menu items." Start Here's own "Build Your
// Database" step routes here, but this page's "Choose a client" picker has
// always been entirely independent of the main dashboard's own agent
// selection (marketing.tsx/voice.tsx/start-here.tsx, which share a
// sessionStorage slot — see admin-agent-selection.ts). The 2 systems have
// no id in common to carry across directly: this project's `clients.id` is
// generated fresh here, unrelated to the main dashboard's `agents.id`
// (which is itself that person's main-dashboard Supabase Auth user id).
// EMAIL is the one thing both sides can resolve the same real person by —
// the same bridge resolveAccessForEmail already uses for login, just run
// in each direction below so database.tsx can look up "does the agent
// selected over there have a client record here" and, the other way,
// voice.tsx/marketing.tsx/start-here.tsx can look up "who, over there, is
// the client I just picked here."
async function findSoiUserIdByEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const cleanEmail = email.toLowerCase().trim();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const found = data.users.find((u) => (u.email ?? "").toLowerCase() === cleanEmail);
    if (found) return found.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

async function findSoiUserEmailById(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) return null;
  return data.user?.email ?? null;
}

// Team-only. Given the email of whoever is selected on the main dashboard
// side, finds their Build My Database client_id, if they have one yet (no
// client_access row means they've simply never opened this section — not
// an error, just nothing to auto-select).
export const resolveSoiClientIdByEmail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { email: string }) => data)
  .handler(async ({ context, data }): Promise<{ clientId: string | null }> => {
    const callerEmail = (context.claims as { email?: string } | undefined)?.email;
    const admin = getSoiAdminClient();
    const callerAccess = callerEmail ? await resolveAccessForEmail(admin, callerEmail) : { role: "none" as const };
    if (callerAccess.role !== "team") {
      throw new Error("Only team members can look up a client by email.");
    }
    const soiUserId = await findSoiUserIdByEmail(admin, data.email);
    if (!soiUserId) return { clientId: null };
    const { data: accessRow } = await admin
      .from("client_access")
      .select("client_id")
      .eq("user_id", soiUserId)
      .maybeSingle();
    return { clientId: accessRow?.client_id ?? null };
  });

// The reverse direction — given a client_id just picked here, finds that
// client's own email (via client_access -> their SOI Builder login) so the
// main dashboard's shared agent-selection storage can be updated to match.
export const resolveSoiClientEmail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ context, data }): Promise<{ email: string | null }> => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);
    const { data: accessRow } = await admin
      .from("client_access")
      .select("user_id")
      .eq("client_id", data.clientId)
      .maybeSingle();
    if (!accessRow) return { email: null };
    const soiEmail = await findSoiUserEmailById(admin, accessRow.user_id);
    return { email: soiEmail };
  });

// Team members manage multiple clients - the picker list for that view.
export const listSoiClients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    const admin = getSoiAdminClient();
    const access = email ? await resolveAccessForEmail(admin, email) : { role: "none" as const };
    if (access.role !== "team") {
      throw new Error("Only team members can view the client list.");
    }
    const { data, error } = await admin
      .from("clients")
      .select("id, name, processing_started_at, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  });

// Shared guard used by every per-client action below: re-resolves the
// caller's access every call (rather than trusting a client_id the browser
// sends) so a client can never pass someone else's client_id and a team
// member is always verified fresh. Small extra cost, real security value.
async function requireClientAccess(
  admin: SupabaseClient,
  email: string | undefined,
  userId: string,
  requestedClientId: string,
): Promise<void> {
  if (!email) throw new Error("Not authenticated");
  const access = await resolveAccessForEmail(admin, email);
  if (access.role === "team") return;
  if (access.role === "client" && access.clientId === requestedClientId) {
    await assertActiveAccount(userId);
    return;
  }
  throw new Error("Not authorized for this client");
}

export const listSoiUploads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);
    const { data: uploads, error } = await admin
      .from("uploads")
      .select("id, file_name, source_label, status, row_count, error_message, created_at")
      .eq("client_id", data.clientId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return uploads;
  });

export const uploadSoiFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { clientId: string; fileName: string; sourceLabel: string; kind: "vcf" | "mapped_csv"; content: string }) =>
      data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    // Calls the SAME upload-file Edge Function that's been running this
    // app in production - not a reimplementation, the real thing.
    const url = process.env["SOI_SUPABASE_URL"];
    const serviceKey = process.env["SOI_SUPABASE_SERVICE_ROLE_KEY"];
    const res = await fetch(`${url}/functions/v1/upload-file`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey!,
      },
      body: JSON.stringify({
        client_id: data.clientId,
        file_name: data.fileName,
        source_label: data.sourceLabel,
        kind: data.kind,
        content: data.content,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? `upload-file failed (${res.status})`);
    return json;
  });

export const deleteSoiUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; uploadId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    // Same behavior as the original delete-upload function (remove Storage
    // file(s) + the uploads row) - reimplemented directly here rather than
    // calling that function over HTTP, because it authenticates its caller
    // with a real per-user access token, which a service-role backend call
    // doesn't have. The access check above (requireClientAccess) already
    // covers exactly what that function's own check covered.
    const { data: upload, error: findErr } = await admin
      .from("uploads")
      .select("id, client_id, file_name, storage_path")
      .eq("id", data.uploadId)
      .single();
    if (findErr || !upload) throw new Error("Upload not found");
    if (upload.client_id !== data.clientId) throw new Error("Not authorized for this client");

    await admin.storage.from("uploads").remove([upload.storage_path, `${upload.storage_path}.mapped.json`]);
    const { error: deleteErr } = await admin.from("uploads").delete().eq("id", data.uploadId);
    if (deleteErr) throw deleteErr;
    return { deleted: upload.file_name };
  });

// Bug fix, 2026-10-15: Mike reported "I went away from the Append Data
// screen and when I came back all data was not saved. I only switched
// windows." That's because the whole feature lived in plain React state -
// switching tabs unmounted the component and threw away the uploaded file
// and its computed matches. Fixed by staging the parsed rows (not the raw
// file - already-parsed JSON round-trips exactly, no re-parsing/CSV-quoting
// edge cases to worry about) in the SAME Storage bucket everything else in
// this file uses, at a fixed per-client path that just gets overwritten on
// every new upload - one file, not a growing history.
//
// Deliberately NOT a row in the `uploads` table: that table is also used to
// tell the real process-upload Edge Function what to process, and a
// DataZapp return file is a completely different shape (its own DataZapp_*
// columns, no mapping) that function has never seen and was never built to
// handle - adding a tracked `uploads` row here risked it getting silently
// swept into a future "Process" run. Storage-only, bypassing that table
// entirely, is the same kind of deliberate bypass as deleteSoiUpload/
// resetSoiDatabase above (talk directly to the backend when the existing
// Edge Function's shape doesn't fit), just via Storage instead of a table.
//
// UPDATE 2026-10-22: the "known limitation" this comment used to end on -
// per-row checkbox state not persisting - turned into a real production
// problem (see appendDataCheckedPath below for the full story) and is now
// fixed. That per-row state lives in its own Storage object rather than
// here, specifically so it can be written on every single click without
// re-uploading the entire file's rows each time.
function appendDataStagingPath(clientId: string): string {
  return `append-data-staging/${clientId}.json`;
}

// Added 2026-10-22 per Mike, after he and a client independently reviewed
// the same Append Data list and ended up with "different lists": "Anything
// that the client unchecks needs to automatically save in real time and
// transfer through to anything on the admin side... the only time that
// list should be deleted is if we decide to go ahead and delete that list."
// Root cause was that per-row checked/unchecked state was never written
// anywhere - every login/every remount of AppendDataTab defaulted back to
// "everyone checked" (see the old comment this replaced, just above), so
// whichever side looked last only ever saw their OWN in-memory guess, never
// what the other side had actually done, and a client who navigated away
// before clicking Download lost everything. This is a second, separate
// Storage object (not merged into the main staging blob above) specifically
// so toggling one checkbox only ever uploads a small
// { checkedRowIndexes: [...] } payload, not the entire uploaded file's rows
// over again on every click.
function appendDataCheckedPath(clientId: string): string {
  return `append-data-staging/${clientId}.checked.json`;
}

export const saveAppendDataStaging = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; fileName: string; rows: DatazappRawRow[] }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const payload = JSON.stringify({ fileName: data.fileName, rows: data.rows });
    const { error } = await admin.storage.from("uploads").upload(appendDataStagingPath(data.clientId), payload, {
      contentType: "application/json",
      upsert: true,
    });
    if (error) throw error;
    // A brand new file means every old row index is meaningless (row 12 in
    // the old file isn't row 12 in this one) - clear out any leftover
    // checked-rows state from a previous upload rather than letting a stale
    // set silently get applied to the new one. Best-effort, same as every
    // other staging cleanup in this file: nothing staged yet is normal, not
    // an error.
    await admin.storage.from("uploads").remove([appendDataCheckedPath(data.clientId)]);
    return { ok: true };
  });

export const getAppendDataStaging = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(
    async ({
      data,
      context,
    }): Promise<{ fileName: string; rows: DatazappRawRow[]; checkedRowIndexes: number[] | null } | null> => {
      const admin = getSoiAdminClient();
      const email = (context.claims as { email?: string } | undefined)?.email;
      await requireClientAccess(admin, email, context.userId, data.clientId);

      const { data: file, error } = await admin.storage.from("uploads").download(appendDataStagingPath(data.clientId));
      if (error) {
        // Nothing staged yet is the normal, expected case (first time opening
        // this tab, or right after "Delete this list") - not an error.
        return null;
      }
      let staged: { fileName: string; rows: DatazappRawRow[] };
      try {
        const text = await file.text();
        staged = JSON.parse(text) as { fileName: string; rows: DatazappRawRow[] };
      } catch {
        return null;
      }

      // Checked-rows state (see appendDataCheckedPath above) comes back
      // bundled with the file itself so the frontend's one restore call on
      // mount gets the complete picture in one round trip. null just means
      // "nobody has saved a checked-rows change for this file yet" - not an
      // error - so the frontend falls back to its normal everyone-starts-
      // checked default.
      let checkedRowIndexes: number[] | null = null;
      const { data: checkedFile } = await admin.storage.from("uploads").download(appendDataCheckedPath(data.clientId));
      if (checkedFile) {
        try {
          const parsed = JSON.parse(await checkedFile.text()) as { checkedRowIndexes: number[] };
          checkedRowIndexes = parsed.checkedRowIndexes;
        } catch {
          checkedRowIndexes = null;
        }
      }

      return { ...staged, checkedRowIndexes };
    },
  );

// Saves the Stage 1 review table's checked/unchecked state in real time -
// called from toggleRow/toggleAllVisible in AppendDataTab on every single
// change, the same fire-immediately-on-every-click pattern setSoiReviewFlag
// already uses elsewhere in this file (see `toggle`/`toggleAll` in
// database.tsx). Not debounced, on purpose - Mike's complaint was that
// "real time" wasn't actually happening, so this errs toward one small
// request per click rather than batching and risking the same lost-progress
// problem if the client navigates away between a debounce firing.
export const saveAppendDataCheckedRows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; checkedRowIndexes: number[] }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const payload = JSON.stringify({ checkedRowIndexes: data.checkedRowIndexes });
    const { error } = await admin.storage.from("uploads").upload(appendDataCheckedPath(data.clientId), payload, {
      contentType: "application/json",
      upsert: true,
    });
    if (error) throw error;
    return { ok: true };
  });

// Deliberate, explicit wipe of a client's staged Append Data file AND its
// checked-rows state - this is now the ONLY thing that clears either of
// them (see the "real time" comment above appendDataCheckedPath - a
// toggle, a tab switch, or a reload must never do this on their own). The
// frontend's new "Delete this list" button is the one UI entry point that
// calls this.
export const clearAppendDataStaging = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    await admin.storage
      .from("uploads")
      .remove([appendDataStagingPath(data.clientId), appendDataCheckedPath(data.clientId)]);
    return { ok: true };
  });

// Full "start over" for a client, added 2026-10-15 per Mike: "There should
// be a reset button on the Upload screen anytime you want to rerun a new
// database. People may come back and add contacts to it or clean their
// list." Wipes every uploaded file AND every contact this client has, so
// the next upload starts completely clean rather than deduping/merging
// against leftover data from a previous round. Irreversible, on purpose -
// the frontend gates this behind a type-the-client's-name confirmation
// before ever calling it.
export const resetSoiDatabase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    // 1. Remove every uploaded file's Storage object(s) + row - same cleanup
    // deleteSoiUpload above already does one file at a time.
    const { data: uploads, error: uploadsErr } = await admin
      .from("uploads")
      .select("id, storage_path")
      .eq("client_id", data.clientId);
    if (uploadsErr) throw uploadsErr;
    for (const u of uploads ?? []) {
      await admin.storage.from("uploads").remove([u.storage_path, `${u.storage_path}.mapped.json`]);
    }
    const { error: deleteUploadsErr } = await admin.from("uploads").delete().eq("client_id", data.clientId);
    if (deleteUploadsErr) throw deleteUploadsErr;

    // 1b. Also clear any staged Append Data file AND its checked-rows state
    // (see saveAppendDataStaging/appendDataCheckedPath below) - both live
    // outside the `uploads` table entirely (on purpose, so neither ever gets
    // picked up by process-upload), so neither would be touched by the loop
    // above at all. Best-effort: a missing object here is not an error,
    // there's just nothing staged.
    await admin.storage
      .from("uploads")
      .remove([appendDataStagingPath(data.clientId), appendDataCheckedPath(data.clientId)]);

    // 2. Delete every review flag tied to this client's contacts FIRST -
    // review_flags has no client_id column of its own (it's keyed off
    // contact_id, same note as setSoiReviewFlag below), so this isn't
    // something to leave to an assumed cascade on the contacts delete next.
    let contactIds: string[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data: rows, error } = await admin
        .from("contacts")
        .select("id")
        .eq("client_id", data.clientId)
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      contactIds = contactIds.concat((rows ?? []).map((r) => r.id as string));
      if (!rows || rows.length < PAGE_SIZE) break;
    }
    for (let i = 0; i < contactIds.length; i += 500) {
      const { error } = await admin
        .from("review_flags")
        .delete()
        .in("contact_id", contactIds.slice(i, i + 500));
      if (error) throw error;
    }

    // 3. Delete every contact for this client - the actual reset. One
    // request regardless of row count; Postgrest matches server-side.
    const { error: deleteContactsErr } = await admin.from("contacts").delete().eq("client_id", data.clientId);
    if (deleteContactsErr) throw deleteContactsErr;

    return { deletedContacts: contactIds.length, deletedUploads: (uploads ?? []).length };
  });

type ProcessUploadReport = {
  raw_total: number;
  unique_total: number;
  dedupe_stats: Record<string, number>;
  list_counts: Record<string, number>;
  address_corrections: { name: string; message: string }[];
  borderline_flags: { name: string; email: string; domain: string }[];
};

// Calls the real process-upload Edge Function directly - factored out of
// processSoiUploads below so the new DataZapp-append step (further down)
// can reuse it too, after writing newly-appended email/address fields
// straight into `contacts`, to get everyone correctly reclassified out of
// Incomplete/Nonqualified without duplicating any of the real segmentation
// rules here.
async function runProcessUpload(clientId: string): Promise<ProcessUploadReport> {
  const url = process.env["SOI_SUPABASE_URL"];
  const serviceKey = process.env["SOI_SUPABASE_SERVICE_ROLE_KEY"];
  const res = await fetch(`${url}/functions/v1/process-upload`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey!,
    },
    body: JSON.stringify({ client_id: clientId }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? `process-upload failed (${res.status})`);
  const report = json as ProcessUploadReport;
  // Owner rule on top of the sorting service: real first + last name with a
  // phone and/or email belongs on Incomplete, not Non-qualified.
  const moved = await moveQualifiedContactsToIncomplete(getSoiAdminClient(), clientId);
  if (moved > 0 && report.list_counts) {
    report.list_counts = {
      ...report.list_counts,
      nonqualified: Math.max(0, (report.list_counts["nonqualified"] ?? 0) - moved),
      incomplete: (report.list_counts["incomplete"] ?? 0) + moved,
    };
  }
  return report;
}

export const processSoiUploads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }): Promise<ProcessUploadReport> => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);
    return runProcessUpload(data.clientId);
  });

const HUB_LISTS = [
  "direct_mail",
  "email_phone",
  "email_list",
  "incomplete",
  "nonqualified",
  "realtor_excluded",
  "business_excluded",
] as const;

// Every list that has a checkbox review step at all - direct_mail/email_phone
// are opt-OUT (checked = removed), email_list/incomplete are opt-IN (checked
// = kept). The frontend combines these into "checked/total" (opt-in) or
// "survivors/total" (opt-out, i.e. total minus checked) as appropriate - see
// BREAKDOWN_CARDS in database.tsx. Mike wants this same real-time
// transparency (no downloading needed to see who'll make the final list) on
// every reviewable bucket, not just the opt-in ones.
// "nonqualified" added 2026-10-15 per Mike: "The No qualifies list needs the
// ability to be cleaned up too... Need to be able to select all and follow
// same process as email list clean up" - it's now a 5th opt-in review step,
// same pattern as email_list/incomplete.
const CHECKED_COUNT_LISTS = ["direct_mail", "email_phone", "email_list", "incomplete", "nonqualified"] as const;

export const getSoiHubCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const counts: Record<string, number> = {};
    for (const list of HUB_LISTS) {
      const { count, error } = await admin
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("client_id", data.clientId)
        .eq("list_assignment", list);
      if (error) throw error;
      counts[list] = count ?? 0;
    }

    // "!inner" forces the join so filtering on the embedded review_flags
    // columns actually restricts which contacts are counted (a plain left
    // join would still count every contact, flagged or not).
    for (const list of CHECKED_COUNT_LISTS) {
      const { count, error } = await admin
        .from("contacts")
        .select("id, review_flags!inner(flagged)", { count: "exact", head: true })
        .eq("client_id", data.clientId)
        .eq("list_assignment", list)
        .eq("review_flags.review_type", "primary")
        .eq("review_flags.flagged", true);
      if (error) throw error;
      counts[`${list}_checked`] = count ?? 0;
    }

    return counts;
  });

type SoiContactRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  // Added 2026-10-15 alongside the new local export path below - the real
  // `contacts` table has had this column the whole time (confirmed in the
  // exact header of a CSV Mike sent: "first_name,last_name,address,
  // address_2,city,state,zip,email,phone,notes,sources"), it just wasn't
  // being selected by either fetch helper below, so every export built from
  // them was silently dropping it.
  address_2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  notes: string | null;
  sources: string[] | null;
  list_assignment: string | null;
};

const PAGE_SIZE = 1000;

// Plain paginated fetch of everyone in one list_assignment bucket. Loops on
// .range() instead of a single unbounded select - PostgREST caps a single
// request at 1000 rows by default, and several of Mike's real buckets
// (nonqualified alone has run past 3000) blow past that easily.
async function fetchContactsForList(
  admin: SupabaseClient,
  clientId: string,
  listAssignment: string,
): Promise<SoiContactRow[]> {
  let rows: SoiContactRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("contacts")
      .select(
        "id, first_name, last_name, email, phone, address, address_2, city, state, zip, notes, sources, list_assignment",
      )
      .eq("client_id", clientId)
      .eq("list_assignment", listAssignment)
      .order("last_name", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows = rows.concat(data ?? []);
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

// Same as fetchContactsForList, but with no list_assignment filter at all -
// every contact this client has, regardless of bucket. Used only by the new
// append-data write path below, to find an existing contact to blank-fill-
// merge into by phone number without having to guess which bucket they're
// currently sitting in.
async function fetchAllContactsForClient(admin: SupabaseClient, clientId: string): Promise<SoiContactRow[]> {
  let rows: SoiContactRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("contacts")
      .select(
        "id, first_name, last_name, email, phone, address, address_2, city, state, zip, notes, sources, list_assignment",
      )
      .eq("client_id", clientId)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows = rows.concat(data ?? []);
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

// Same idea, but also joins in each contact's review_flags.flagged - using
// PostgREST's embedded-resource join (contacts JOIN review_flags server
// side) instead of fetching contacts, collecting their ids, then a second
// "WHERE contact_id IN (id1, id2, id3, ...)" lookup. That second shape is
// exactly what previously broke export-lists outright for a big client (see
// that function's own header comment in the recovered backup) - the id list
// gets long enough to blow past a single request's URL length limit.
// getSoiReviewCandidates and getSoiListView's final_full_contact branch had
// that same latent bug; it just never got exercised by a small enough test
// client until now. Paginated the same way as fetchContactsForList above.
async function fetchContactsWithFlags(
  admin: SupabaseClient,
  clientId: string,
  listAssignment: string,
  reviewType: string,
): Promise<(SoiContactRow & { flagged: boolean })[]> {
  let rows: (SoiContactRow & { flagged: boolean })[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await admin
      .from("contacts")
      .select(
        "id, first_name, last_name, email, phone, address, address_2, city, state, zip, notes, sources, list_assignment, review_flags(flagged)",
      )
      .eq("client_id", clientId)
      .eq("list_assignment", listAssignment)
      .eq("review_flags.review_type", reviewType)
      .order("last_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []).map((row: Record<string, unknown>) => {
      const { review_flags, ...contact } = row;
      const rf = review_flags as { flagged: boolean }[] | { flagged: boolean } | null;
      const flagged = Array.isArray(rf) ? rf.some((r) => r?.flagged) : !!rf?.flagged;
      return { ...(contact as SoiContactRow), flagged };
    });
    rows = rows.concat(page);
    if (page.length === 0) break;
    from += page.length;
  }
  return rows;
}

async function fetchReviewedContacts(admin: SupabaseClient, clientId: string) {
  const groups = await Promise.all(PRIMARY_REVIEW_LISTS.map((list) => fetchContactsWithFlags(admin, clientId, list, "primary")));
  return groups.flat().filter(isPrimaryReviewSurvivor).map(({ flagged, ...contact }) => contact);
}

async function fetchFinalMarketableContacts(admin: SupabaseClient, clientId: string) {
  const [reviewed, full, email] = await Promise.all([
    fetchReviewedContacts(admin, clientId),
    fetchContactsForList(admin, clientId, "appended_full_data"),
    fetchContactsForList(admin, clientId, "appended_email"),
  ]);
  return dedupeContactRows([...reviewed, ...full, ...email]);
}

// Review-flag joins for the 3-step wizard (primary review_type only - the
// same lists the original wizard reviewed). Read-only, so reimplementing
// this one small join here (rather than only ever calling export-lists) is
// safe - it doesn't change how any contact is classified.
export const getSoiReviewCandidates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      // "nonqualified" added 2026-10-15 - it's now a reviewable list too.
      listAssignment: "direct_mail" | "email_phone" | "email_list" | "incomplete" | "nonqualified";
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    return fetchContactsWithFlags(admin, data.clientId, data.listAssignment, "primary");
  });

// Browsable (read-only, no checkboxes) views the old app's tab bar showed
// alongside the 3 review steps: the pure "everyone in this bucket" lists
// (nonqualified/realtor_excluded/business_excluded), and two COMPUTED
// populations that span multiple list_assignment values, matching the exact
// same logic export-lists already uses for those two CSV scopes - safe to
// mirror here since these are read-only, nothing is reclassified.
export const getSoiListView = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      view: "nonqualified" | "realtor_excluded" | "business_excluded" | "facebook_audience" | "final_full_contact" | "combine_marketable";
    }) => data,
  )
  .handler(async ({ data, context }): Promise<SoiContactRow[]> => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    if (data.view === "combine_marketable") return fetchFinalMarketableContacts(admin, data.clientId);

    if (data.view === "nonqualified" || data.view === "realtor_excluded" || data.view === "business_excluded") {
      return fetchContactsForList(admin, data.clientId, data.view);
    }

    if (data.view === "facebook_audience") {
      // Same rule as export-lists' facebook_audience scope: everyone not
      // realtor/business-excluded, with an email or phone to target with.
      const lists = ["direct_mail", "email_phone", "email_list", "incomplete", "nonqualified"];
      const groups = await Promise.all(lists.map((l) => fetchContactsForList(admin, data.clientId, l)));
      return groups.flat().filter((c) => !!(c.email || c.phone));
    }

    // "final_full_contact" - same survivor + full-8-field rule export-lists
    // uses for its matching CSV scope. Uses the same join-based, paginated
    // fetch as getSoiReviewCandidates above - this branch used to build a
    // flat id list across all 4 review lists and look up flags separately,
    // which is exactly the shape that can blow past a URL length limit for
    // a client with a lot of contacts. "nonqualified" added 2026-10-15, now
    // that it's a reviewable opt-in list too (see isPrimaryReviewSurvivor) -
    // anyone Mike actually checks "keep" there, who also happens to have a
    // complete 8-field record, now counts toward this list same as a kept
    // Email List/Incomplete contact already did.
    return (await fetchReviewedContacts(admin, data.clientId)).filter(hasAllEightContactFields);
  });

export const setSoiReviewFlag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; contactId: string; reviewType: string; flagged: boolean }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    // Confirm the contact actually belongs to this client before writing -
    // review_flags itself has no client_id column (it's keyed off
    // contact_id only), so this is the one place that boundary has to be
    // enforced explicitly.
    const { data: contact, error: contactErr } = await admin
      .from("contacts")
      .select("id, client_id")
      .eq("id", data.contactId)
      .single();
    if (contactErr || !contact || contact.client_id !== data.clientId) {
      throw new Error("Not authorized for this contact");
    }

    const { error } = await admin.from("review_flags").upsert(
      {
        contact_id: data.contactId,
        review_type: data.reviewType,
        flagged: data.flagged,
        flagged_by: email ?? "unknown",
      },
      { onConflict: "contact_id,review_type" },
    );
    if (error) throw error;
    return { ok: true };
  });

// Lets one field on one contact be fixed in place from a review screen,
// 2026-11-05 per Mike: "Add an edit feature on all screens that have data
// displayed like this so that if there is an error uploaded we can easily
// click edit and fix it vs having to download it or fix later... Add a
// pencil icon next to the Keep checkbox." Covers the two review screens that
// read real, already-saved `contacts` rows (the main Review tab, and the
// Final Combined List's Needs Data table) - the two Append Data screens use
// a different mechanism (DatazappRowOverride, passed straight into
// finalizeDatazappAppend/finalizeDatazappEmailList above) since those tables
// show a live preview re-derived from an uploaded file each time, not a
// saved contact row with an id yet.
export const updateReviewContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      contactId: string;
      fields: Partial<{
        first_name: string;
        last_name: string;
        email: string;
        phone: string;
        address: string;
        city: string;
        state: string;
        zip: string;
      }>;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    // Scoped to both the contact id AND this client - never trust contactId
    // alone, same boundary setSoiReviewFlag enforces just above.
    const { error } = await admin
      .from("contacts")
      .update(data.fields)
      .eq("id", data.contactId)
      .eq("client_id", data.clientId);
    if (error) throw error;
    return { ok: true };
  });

export const exportSoiList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; scope: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const url = process.env["SOI_SUPABASE_URL"];
    const serviceKey = process.env["SOI_SUPABASE_SERVICE_ROLE_KEY"];
    const res = await fetch(`${url}/functions/v1/export-lists`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey!,
      },
      body: JSON.stringify({ client_id: data.clientId, scope: data.scope }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? `export-lists failed (${res.status})`);
    return json as {
      files?: Record<string, string>;
      contacts?: {
        id: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone: string | null;
        address: string | null;
        address_2: string | null;
        city: string | null;
        state: string | null;
        zip: string | null;
        notes: string | null;
        sources: string[] | null;
        list_assignment: string | null;
        already_selected: boolean;
        missing: string[];
      }[];
      warnings?: string[];
    };
  });

// ============================================================================
// DataZapp append verification — a second-round "Append Data" step added
// 2026-10-15 at Mike's request. The problem it solves: contacts missing an
// email/mailing address get sent out to DataZapp (a third-party append
// service, keyed on first name + last name + phone) to fill those gaps in -
// mainly for direct mail, which is the actual product being sold. DataZapp's
// reply often attaches the WRONG name to the address it finds, because it's
// matching at the household/address level, not the individual - it hands
// back whichever resident it has on file (a spouse, a prior occupant), not
// necessarily the exact person Mike sent it. Mike's own words: "not
// everything that appends matches the names... Mike and Michael, Kate and
// Catherine... we need to know that's probably the same person."
//
// Built against two real sample files Mike sent (DataZapp's actual export
// format - 44 columns, 927 rows), not guessed. What they showed:
//   - DataZapp returns SOME data (at minimum an address) for 640 of 927 rows
//     here; an appended email is rarer (382 of 927) - address really is the
//     main yield, matching what Mike's actually after.
//   - Of the 640 with a name back, only 209 (~33%) matched the original
//     first+last name exactly. The rest split between genuine nicknames,
//     a same-household resident returned instead of the person asked for
//     (DataZapp_FIRST2/LAST2 carries a second household name on 144 rows,
//     and it's often the real match when the primary slot isn't - e.g. "Don
//     Blevins" came back with primary "Beverly Blevins" [his spouse] and
//     secondary "Donald Blevins" [Don's own formal name]), and outright
//     wrong-address matches sharing no name at all with the original.
//
// REDESIGNED TWICE the same day this first went out, both times from real
// usage, not guessing again:
//   1. First redesign: the very first version auto-applied confirmed/
//      household matches straight into the client's existing `contacts`
//      (looked up by phone) with no review step. Mike tested it live and got
//      "Applied: Updated 0 of 927 contacts," and separately said the
//      no-review design was wrong regardless: "just because the data is
//      appended doesn't mean they're going to keep them."
//   2. Second redesign (this one): Mike then said the whole premise of
//      looking anything up in `contacts` was wrong - "The append data should
//      have nothing to do with the prior contacts... I'm uploading an
//      appended list that's still showing me zero results because I don't
//      have that data from the original upload, so it doesn't make sense."
//      His own words for the actual process: upload the DataZapp file, see
//      every match and mismatch, clean it up, decide who to keep - and the
//      result is its own standalone list, same kind of thing as "Final Full
//      Contact," not written into any contact record. That's what finally
//      explains the "0 of 927" - the old version needed a phone match
//      against stored contacts to find anything at all, and this client's
//      didn't produce one, which should never have been able to block
//      anything in the first place.
//
// What this means structurally: this whole feature no longer reads or
// writes the `contacts` table at all. A DataZapp return file already
// carries its own original First Name/Last Name/Phone/Email columns
// (that's exactly what Mike sent DataZapp to begin with) right alongside
// DataZapp's appended DataZapp_* columns - so confirming a match is purely a
// same-row comparison inside the uploaded file itself, nothing to look up
// anywhere. The nickname-cluster matching logic below is UNCHANGED from the
// very first version and still verified against the same real 927-row file;
// only what the tiers get used for changed - straight into a downloadable
// list, never into any contact record.
// ============================================================================

// Clusters of common American first-name nicknames/formal-name pairs, so
// "Jim" on the original contact and "James" on DataZapp's reply count as
// confirmed, not a mismatch - per Mike, "we need to know that's probably the
// same person." Not exhaustive (there's no complete list of every nickname
// in English) - add a row here any time a real one gets missed; each row is
// its own self-contained cluster, order doesn't matter.
const NICKNAME_CLUSTERS: string[][] = [
  ["james", "jim", "jimmy", "jamie"],
  ["michael", "mike", "mikey", "mick", "mickey", "micheal"],
  ["robert", "bob", "bobby", "rob", "robbie"],
  ["william", "bill", "billy", "will", "willy", "liam"],
  ["richard", "rick", "ricky", "rich", "dick"],
  ["charles", "charlie", "chuck", "chas", "chick"],
  ["thomas", "tom", "tommy"],
  ["christopher", "chris", "topher", "kit"],
  ["daniel", "dan", "danny"],
  ["matthew", "matt", "matty"],
  ["anthony", "tony"],
  ["joseph", "joe", "joey"],
  ["david", "dave", "davey", "davy"],
  ["edward", "ed", "eddie", "eddy", "ted", "teddy"],
  ["donald", "don", "donnie", "donny"],
  ["steven", "stephen", "steve", "stevie"],
  ["kenneth", "ken", "kenny"],
  ["jeffrey", "jeff", "geoff", "geoffrey"],
  ["timothy", "tim", "timmy"],
  ["ronald", "ron", "ronnie"],
  ["gerald", "gerry", "jerry"],
  ["lawrence", "larry"],
  ["patrick", "pat", "paddy", "patsy"],
  ["raymond", "ray"],
  ["gregory", "greg", "gregg"],
  ["alexander", "alex", "xander", "al"],
  ["nicholas", "nick", "nicky", "nico"],
  ["benjamin", "ben", "benny", "benji"],
  ["samuel", "sam", "sammy"],
  ["jonathan", "jon", "jonny"],
  ["john", "johnny", "jack", "jock"],
  ["jacob", "jake", "jakey"],
  ["henry", "hank"],
  ["frederick", "fred", "freddie", "freddy"],
  ["francis", "frank", "frankie"],
  ["walter", "walt", "wally"],
  ["albert", "al", "bert", "bertie"],
  ["arthur", "art", "artie"],
  ["eugene", "gene"],
  ["harold", "harry", "hal"],
  ["howard", "howie"],
  ["joshua", "josh"],
  ["nathaniel", "nathan", "nate"],
  ["zachary", "zach", "zack", "zak"],
  ["peter", "pete", "petey"],
  ["philip", "phillip", "phil"],
  ["vincent", "vince", "vinny"],
  ["martin", "marty"],
  ["douglas", "doug"],
  ["bradley", "brad"],
  ["russell", "russ"],
  ["victor", "vic"],
  ["leonard", "leo", "lenny"],
  ["theodore", "ted", "teddy", "theo"],
  ["dominic", "dom"],
  ["andrew", "andy", "drew"],
  ["marcus", "mark", "marc"],
  ["randall", "randal", "randy"],
  ["dwayne", "dwane", "duane"],
  ["elias", "eli"],
  ["ernest", "ernie", "erny"],
  ["elizabeth", "liz", "lizzie", "beth", "betty", "eliza", "liza", "betsy"],
  ["katherine", "katharine", "catherine", "kathryn", "kate", "katie", "kathy", "cathy", "kit", "kitty", "cat", "kat"],
  ["margaret", "maggie", "peggy", "meg", "margie", "marge", "margo"],
  ["patricia", "pat", "patty", "tricia", "trish"],
  ["jennifer", "jen", "jenny", "jenn"],
  ["barbara", "barb", "babs"],
  ["susan", "sue", "susie", "suzy", "suzanne"],
  ["deborah", "debra", "deb", "debbie"],
  ["sandra", "sandy"],
  ["cynthia", "cindy"],
  ["angela", "angie"],
  ["rebecca", "becky", "becca"],
  ["stephanie", "steph"],
  ["nicole", "nikki", "nicki"],
  ["christina", "christine", "christy", "tina", "christie"],
  ["jacqueline", "jackie", "jacky"],
  ["theresa", "teresa", "terry", "terri", "tess", "tessa"],
  ["frances", "fran", "francie"],
  ["kimberly", "kim", "kimmy"],
  ["sherry", "sheri", "sherri"],
  ["judith", "judy"],
  ["virginia", "ginny", "ginger"],
  ["diane", "diana", "di", "didi"],
  ["carol", "carole", "carrie"],
  ["janet", "jan", "jannie"],
  ["kathleen", "kathy", "kate", "katie"],
  ["michelle", "shelly", "shelley", "shell"],
  ["laura", "lori", "laurie"],
  ["amanda", "mandy"],
  ["melissa", "missy", "mel"],
  ["victoria", "vicky", "vicki", "vickie", "tori"],
  ["samantha", "sam", "sammy"],
  ["jessica", "jess", "jessie"],
  ["gabrielle", "gabby", "gabi"],
  ["isabella", "bella", "izzy"],
  ["olivia", "liv", "livvy"],
  ["natalie", "nat", "natty"],
  ["constance", "connie"],
  ["bonita", "bonnie"],
  ["dorothy", "dot", "dottie"],
  ["lillian", "lily", "lil"],
  ["rosalind", "roz", "rosie"],
  ["penelope", "penny"],
  ["josephine", "jo", "josie"],
  ["geraldine", "gerry", "jerry"],
  ["wilhelmina", "billie", "mina"],
];

const NICKNAME_LOOKUP: Map<string, number> = (() => {
  const map = new Map<string, number>();
  NICKNAME_CLUSTERS.forEach((cluster, idx) => {
    for (const name of cluster) map.set(name, idx);
  });
  return map;
})();

function normalizeNameToken(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z]/g, "");
}

// True if two first names are plausibly the same person - exactly, or via a
// known nickname/formal-name pair above. Blank on either side never counts
// as a match - there's nothing real to compare.
function firstNamesEquivalent(a: string, b: string): boolean {
  const na = normalizeNameToken(a);
  const nb = normalizeNameToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = NICKNAME_LOOKUP.get(na);
  const cb = NICKNAME_LOOKUP.get(nb);
  return ca !== undefined && ca === cb;
}

function sameLastName(a: string, b: string): boolean {
  const na = normalizeNameToken(a);
  const nb = normalizeNameToken(b);
  return !!na && !!nb && na === nb;
}

// One row of a DataZapp return file, exactly as DataZapp's own export names
// its columns (confirmed against two real sample files Mike sent 2026-10-15,
// not guessed). Never user-mapped like the normal Upload tab's files are -
// this is always the same tool's fixed export format, so the frontend reads
// these exact headers directly. Critically, this file already carries the
// ORIGINAL First Name/Last Name/Phone/Email columns Mike sent DataZapp,
// right alongside DataZapp's own appended DataZapp_* columns - so every
// comparison below is a same-row, same-file comparison, nothing looked up
// anywhere else.
type DatazappRawRow = Record<string, string>;

// Case/whitespace-tolerant header lookup, added 2026-11-27 per Mike: "The
// header columns might not all match exactly to our rules so I think we are
// missing data there with it potentially." This file's address/city/state/
// zip/email/DoNotCall/company-name reads (everything that goes through this
// function) previously required DataZapp's header to match byte-for-byte -
// same class of silent-failure bug as the first/last name and phone/email
// fixes above, just never hit yet for these columns. Exact match is tried
// first (zero behavior change for the normal case); only on a miss does it
// fall back to scanning every column for a case/whitespace-insensitive
// match.
function dzField(row: DatazappRawRow, header: string): string {
  if (row[header] != null) return row[header].trim();
  const target = header.trim().toLowerCase();
  for (const key of Object.keys(row)) {
    if (key.trim().toLowerCase() === target) {
      const v = row[key];
      if (v != null) return v.trim();
    }
  }
  return "";
}

// Mirrors the main Upload tab's multi-column consolidation fix (2026-10-15,
// "Phone 1, Phone 2... you need to be smarter than that") - this file's own
// `phone`/`originalEmail` reads below used to look at exactly one hardcoded
// column ("Phone 1", "Email 1") and nothing else. That's the same bug in a
// second place: a DataZapp return file can carry "Email 1"/"Email 2" (or
// just "Phone"/"Email" with no number) same as a normal CRM export, and
// whichever one actually has the person's real value isn't guaranteed to be
// column 1. Root-caused directly from Mike's report of a mismatch-tier row
// with "a valid email, first name and last name" that still didn't make it
// onto the Stage 2 email list - this is why. Scans every column on the row
// (not a fixed list) for anything spelled "phone"/"email" with an optional
// trailing number, and returns the first non-blank value found, in column
// order.
function firstNonBlankMatching(row: DatazappRawRow, pattern: RegExp): string {
  for (const key of Object.keys(row)) {
    if (pattern.test(key.trim())) {
      const v = (row[key] ?? "").trim();
      if (v) return v;
    }
  }
  return "";
}

type DatazappMatchTier = "confirmed" | "household" | "mismatch" | "no_data";

type DatazappMatchResult = {
  tier: DatazappMatchTier;
  firstName: string;
  lastName: string;
  phone: string;
  originalEmail: string;
  // The raw email DataZapp appended, regardless of tier - added 2026-10-15
  // for Stage 2 ("Email List") below, which trusts it even on a mismatch/
  // no_data row, unlike `finalFields.email` (still tier-gated, used only by
  // Stage 1/"Appended Full Data", which stays exactly as cautious as before
  // about not attaching a mismatched identity's email to a direct mail
  // record). Mike, on Stage 2 specifically: "The people who direct mail does
  // not match does NOT mean we throw away their email because they will
  // just go on email list" - a mismatch row not being trustworthy enough for
  // a mailing address doesn't mean its appended email is worthless too.
  dzEmail: string;
  appendedName: string;
  finalFields: { email: string; address: string; address_2: string; city: string; state: string; zip: string };
  doNotCall: boolean;
  possibleBusiness: string | null;
};

function formatZip(zip: string, zip4: string): string {
  if (!zip) return "";
  return zip4 ? `${zip}-${zip4}` : zip;
}

// The actual matching logic - purely a within-the-row comparison between
// the original name DataZapp was given (First Name/Last Name, right there
// in the file) and the name DataZapp handed back (DataZapp_First/Last, or
// the secondary DataZapp_FIRST2/LAST2 resident slot). Nothing here reads or
// writes any contact record - see this section's header comment for why
// that's the point of this redesign, not an oversight.
function matchDatazappRow(row: DatazappRawRow): DatazappMatchResult {
  // Bug fix, 2026-11-05 - Mike reported a file that "showed everything fine
  // and was working" the first time, then came back 0 confirmed matches (109
  // "name doesn't match", 61 "nothing to add") on a reupload he said was the
  // same data. The file he sent had first_name/last_name (lowercase,
  // underscore - this app's own `contacts` table column names, not this
  // app's own CSV export's "First Name"/"Last Name" header style) instead of
  // the exact "First Name"/"Last Name" this always required with no
  // fallback - so firstName/lastName read as "" for every single row, and
  // "Blank on either side never counts as a match" (see firstNamesEquivalent
  // above) silently failed every row as a mismatch instead of a confirmed
  // match, with nothing in the UI to explain why. phone/originalEmail just
  // below already had a tolerant regex fallback (firstNonBlankMatching) for
  // exactly this kind of header-spelling variance; first/last name never
  // did. Same fix, same pattern: try the exact header this app's own export
  // always uses first (zero behavior change for the normal case), then fall
  // back to any column spelled "first name"/"first_name"/"firstname" (any
  // case, space or underscore or nothing between the words) before giving
  // up and reading as blank.
  const firstName = dzField(row, "First Name") || firstNonBlankMatching(row, /^first[\s_]*name$/i);
  const lastName = dzField(row, "Last Name") || firstNonBlankMatching(row, /^last[\s_]*name$/i);
  const phone =
    dzField(row, "FORMATTED_PHONE_Phone 1") || dzField(row, "Phone 1") || firstNonBlankMatching(row, /^phone\s*\d*$/i);
  const originalEmail = dzField(row, "Email 1") || firstNonBlankMatching(row, /^email\s*\d*$/i);

  const dzFirst = dzField(row, "DataZapp_First");
  const dzLast = dzField(row, "DataZapp_Last");
  const dzFirst2 = dzField(row, "DataZapp_FIRST2");
  const dzLast2 = dzField(row, "DataZapp_LAST2");
  const dzAddress = dzField(row, "DataZapp_Address");
  const dzAddress2 = dzField(row, "DataZapp_ADDRESS2");
  const dzCity = dzField(row, "DataZapp_City");
  const dzState = dzField(row, "DataZapp_State");
  const dzZip = formatZip(dzField(row, "DataZapp_ZIP"), dzField(row, "DataZapp_ZIP_4"));
  const dzEmail = dzField(row, "DataZapp_EMAIL");
  const doNotCall = dzField(row, "DataZapp_DoNotCall").toUpperCase() === "Y";
  const possibleBusiness = dzField(row, "DataZapp_COMPANY_NAME") || null;

  const emptyFields = { email: "", address: "", address_2: "", city: "", state: "", zip: "" };

  if (!dzFirst && !dzLast && !dzAddress) {
    return {
      tier: "no_data",
      firstName,
      lastName,
      phone,
      originalEmail,
      dzEmail,
      appendedName: "",
      finalFields: emptyFields,
      doNotCall,
      possibleBusiness: null,
    };
  }

  const appendedName = [dzFirst, dzLast].filter(Boolean).join(" ");

  // Primary slot: exact or nickname-equivalent first name, exact last name.
  const primaryConfirmed = sameLastName(dzLast, lastName) && firstNamesEquivalent(dzFirst, firstName);
  // Secondary resident (DataZapp_FIRST2/LAST2) catches the real match when
  // DataZapp's primary slot handed back a spouse/other household member
  // instead - confirmed against Mike's real sample data, see this section's
  // header comment for a concrete example.
  const secondaryConfirmed = sameLastName(dzLast2, lastName) && firstNamesEquivalent(dzFirst2, firstName);

  if (primaryConfirmed || secondaryConfirmed) {
    return {
      tier: "confirmed",
      firstName,
      lastName,
      phone,
      originalEmail,
      dzEmail,
      appendedName,
      // Keep whatever original email this row already had (it may have one
      // if it was only missing an address) - only fall back to DataZapp's
      // appended email when there wasn't one.
      finalFields: {
        email: originalEmail || dzEmail,
        address: dzAddress,
        address_2: dzAddress2,
        city: dzCity,
        state: dzState,
        zip: dzZip,
      },
      doNotCall,
      possibleBusiness,
    };
  }

  // Last name agrees (either slot) but no first name matches at all - most
  // plausibly the same household (a spouse or other resident), not a wrong
  // address. Direct mail to that address is still almost certainly good -
  // Mike's actual goal ("mainly direct mail, because we want them to order
  // direct mail from us") doesn't depend on the first name being exact. The
  // appended EMAIL is deliberately withheld in this tier: sending under the
  // wrong identity is a real risk an address isn't.
  const householdMatch = sameLastName(dzLast, lastName) || sameLastName(dzLast2, lastName);
  if (householdMatch) {
    return {
      tier: "household",
      firstName,
      lastName,
      phone,
      originalEmail,
      dzEmail,
      appendedName,
      finalFields: {
        email: originalEmail,
        address: dzAddress,
        address_2: dzAddress2,
        city: dzCity,
        state: dzState,
        zip: dzZip,
      },
      doNotCall,
      possibleBusiness,
    };
  }

  return {
    tier: "mismatch",
    firstName,
    lastName,
    phone,
    originalEmail,
    dzEmail,
    appendedName,
    finalFields: emptyFields,
    doNotCall,
    possibleBusiness: null,
  };
}

function emptyTierCounts(): Record<DatazappMatchTier, number> {
  return { confirmed: 0, household: 0, mismatch: 0, no_data: 0 };
}

// REDESIGNED TWICE the same day this first went out - see this section's
// header comment for the full story. This second pass is the one Mike
// actually asked for: "The append data should have nothing to do with the
// prior contacts... I'm uploading an appended list that's still showing me
// zero results because I don't have that data from the original upload, so
// it doesn't make sense." His description of the process, in his own words:
// "you upload the appended data file. It's going to give you all the
// matches. It's going to give you all the mismatches, and then it's going
// to clean that list up so that we could only take the correct data at the
// end of the day, and it's going to ask us who we're keeping." That's
// exactly what previewDatazappAppend/finalizeDatazappAppend below do - the
// review table UI itself (checkbox per row, defaulted checked, Select
// all/Clear all, search) is unchanged from the first redesign, since Mike
// confirmed that part was right; what's gone is any read or write against
// the `contacts` table.
//
// One row of what the review wizard shows and lets Mike's team check/uncheck
// - only ever built for the confirmed/household tiers, since mismatch/
// no_data rows have nothing worth keeping either way (they still show up in
// `counts` for visibility, just not as reviewable rows). `rowIndex` is this
// row's position in the uploaded file - the stable key the frontend's
// checkboxes use, and what finalizeDatazappAppend's `includedRowIndexes`
// refers back to.
type DatazappReviewRow = {
  rowIndex: number;
  firstName: string;
  lastName: string;
  phone: string;
  tier: "confirmed" | "household";
  originalEmail: string;
  finalEmail: string;
  finalAddress: string;
  finalAddress2: string;
  finalCity: string;
  finalState: string;
  finalZip: string;
  doNotCall: boolean;
  possibleBusiness: string | null;
};

// Shared by getSoiListView's final_full_contact branch AND the new
// exportSoiListLocal below - hoisted to module scope on 2026-10-15 so there
// is only ever ONE copy of this business rule. There used to be a second,
// independent copy of this exact logic inside the remote export-lists Edge
// Function, and the two quietly drifted apart: this local copy already fixed
// the URL-length-limit bug (see fetchContactsWithFlags's header comment
// above), but the remote copy never got that fix, so for a big-enough client
// "Final: Full Contact (ready to use)" showed a correct nonzero count on
// screen (from this local copy) while its CSV download came back completely
// empty (from the still-broken remote copy) - confirmed directly against a
// real file Mike sent (full_contact_ready_to_use_8.csv: header row only, zero
// data rows) for a client whose Review tab showed "Complete Data 391/470".
// Hoisting this out and having BOTH the on-screen count and the download use
// the same function removes the drift entirely rather than just patching one
// side of it.
function hasAllEightContactFields(c: SoiContactRow): boolean {
  return !!(c.first_name && c.last_name && c.email && c.phone && c.address && c.city && c.state && c.zip);
}

// Read-only dry run: parses + matches a just-uploaded DataZapp return file
// purely against itself (see the matching-logic comment above) and reports
// what's reviewable, without touching any contact record.
export const previewDatazappAppend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; rows: DatazappRawRow[] }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    // Still gated behind normal client access, same as every other
    // SOI-builder function - just no longer reads anything from `contacts`.
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const results = data.rows.map((row) => matchDatazappRow(row));

    const counts = emptyTierCounts();
    for (const r of results) counts[r.tier]++;

    const reviewRows: DatazappReviewRow[] = [];
    results.forEach((r, rowIndex) => {
      if (r.tier !== "confirmed" && r.tier !== "household") return;
      reviewRows.push({
        rowIndex,
        firstName: r.firstName,
        lastName: r.lastName,
        phone: r.phone,
        tier: r.tier,
        originalEmail: r.originalEmail,
        finalEmail: r.finalFields.email,
        finalAddress: r.finalFields.address,
        finalAddress2: r.finalFields.address_2,
        finalCity: r.finalFields.city,
        finalState: r.finalFields.state,
        finalZip: r.finalFields.zip,
        doNotCall: r.doNotCall,
        possibleBusiness: r.possibleBusiness,
      });
    });

    // Mismatch rows have nothing to keep, but a small sample is still
    // useful for spot-checking that the "no name in common at all" calls
    // are actually right.
    const sampleMismatch = results
      .filter((r) => r.tier === "mismatch")
      .slice(0, 25)
      .map((r) => ({
        originalName: [r.firstName, r.lastName].filter(Boolean).join(" ") || "(no name)",
        appendedName: r.appendedName,
      }));

    return {
      total: results.length,
      counts,
      doNotCallCount: results.filter((r) => r.doNotCall).length,
      possibleBusinessCount: results.filter((r) => r.possibleBusiness).length,
      reviewRows,
      sampleMismatch,
    };
  });

// What the review wizard hands back per kept row - the shape the
// downloadable CSV is built from. Plain contact-style fields, no tier/match
// metadata, since this is meant to be a clean list Mike can upload straight
// into Suite Assist or anywhere else - its own standalone list, same kind
// of thing as "Final Full Contact," not written into any contact record.
type DatazappKeptRow = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  address_2: string;
  city: string;
  state: string;
  zip: string;
};

function csvEscape(value: string | null): string {
  const v = value ?? "";
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function buildDatazappCsv(rows: DatazappKeptRow[]): string {
  const headers = ["First Name", "Last Name", "Email", "Phone", "Address", "Address 2", "City", "State", "Zip"];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [r.first_name, r.last_name, r.email, r.phone, r.address, r.address_2, r.city, r.state, r.zip]
        .map(csvEscape)
        .join(","),
    );
  }
  return lines.join("\n");
}

// List assignments this append-data write path is allowed to promote a
// contact INTO. The reverse - protecting someone already in one of these
// three from being reassigned OUT by a later append-data run - is what
// PROTECTED_LIST_ASSIGNMENTS below is for.
const PROTECTED_LIST_ASSIGNMENTS = new Set(["direct_mail", "email_phone", "email_list"]);

const CONTACT_MERGE_FIELDS = [
  "first_name",
  "last_name",
  "email",
  "phone",
  "address",
  "address_2",
  "city",
  "state",
  "zip",
] as const;

type AppendWriteFields = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  address_2: string;
  city: string;
  state: string;
  zip: string;
};

// Writes finalized append-data rows into `contacts` under a new
// list_assignment bucket ("appended_full_data" or "appended_email") - added
// 2026-10-15 per Mike's request to treat these as real exportable buckets
// ("Appended Full Data, and Appended Email" as entries in the new Export tab
// Marketable section, combinable into one final database). This REVERSES
// the "no database write of any kind" decision documented above
// finalizeDatazappAppend's original version - that decision was about the
// MATCHING step never depending on `contacts` (still true, unchanged,
// matchDatazappRow still never reads a contact record), not about where the
// kept results end up once Mike's team has decided who to keep.
//
// Matches by phone only, and only at this write step (never during preview/
// matching) - looks up every one of this client's contacts once up front
// rather than one query per row. Blank-fill-only merge, same philosophy as
// process-upload's own real logic: never overwrites a field that already
// has real data. list_assignment is the one exception - it DOES get
// reassigned on a match, because being found here means DataZapp appended
// something for a person who was missing data, which is the whole point of
// promoting them into this bucket - UNLESS they're already sitting in
// direct_mail/email_phone/email_list, the three buckets the real pipeline
// already considers fully qualified; this never downgrades someone out of
// those on the (unlikely, since Mike only sends DataZapp people missing
// data in the first place) chance they show up in an append file too.
async function upsertAppendedContacts(
  admin: SupabaseClient,
  clientId: string,
  rows: AppendWriteFields[],
  listAssignment: string,
): Promise<{ updated: number; inserted: number }> {
  const existing = await fetchAllContactsForClient(admin, clientId);
  // Phone first, then email: many contacts missing a mailing address have no
  // phone on file, and an unmatched row would be added as a second person.
  const byPhone = new Map<string, SoiContactRow>();
  const byEmail = new Map<string, SoiContactRow>();
  for (const c of existing) {
    const pk = phoneMatchKey(c.phone);
    if (pk && !byPhone.has(pk)) byPhone.set(pk, c);
    const ek = emailMatchKey(c.email);
    if (ek && !byEmail.has(ek)) byEmail.set(ek, c);
  }

  const updates: Promise<unknown>[] = [];
  const toInsert: Record<string, unknown>[] = [];

  for (const row of rows) {
    const match = byPhone.get(phoneMatchKey(row.phone)) ?? byEmail.get(emailMatchKey(row.email));
    if (!match) {
      toInsert.push({ client_id: clientId, list_assignment: listAssignment, ...row });
      continue;
    }
    const merged: Record<string, unknown> = {};
    for (const field of CONTACT_MERGE_FIELDS) {
      if (!match[field] && row[field]) merged[field] = row[field];
    }
    if (!PROTECTED_LIST_ASSIGNMENTS.has(match.list_assignment ?? "")) {
      merged["list_assignment"] = listAssignment;
    }
    if (Object.keys(merged).length > 0) {
      updates.push(
        Promise.resolve(admin.from("contacts").update(merged).eq("id", match.id)).then(({ error }) => {
          if (error) throw error;
        }),
      );
    }
  }

  // Bounded concurrency rather than one giant Promise.all - hundreds of
  // individual updates (each a different row, different merged fields, so
  // they can't be collapsed into one batch statement) fired all at once is
  // more connections than this is worth risking.
  for (let i = 0; i < updates.length; i += 25) {
    await Promise.all(updates.slice(i, i + 25));
  }
  for (let i = 0; i < toInsert.length; i += 500) {
    const { error } = await admin.from("contacts").insert(toInsert.slice(i, i + 500));
    if (error) throw error;
  }

  return { updated: updates.length, inserted: toInsert.length };
}

// A manual correction to one row made in the review table, 2026-11-05 - Mike
// asked for an edit/pencil icon on "all screens that have data displayed
// like this" rather than making someone download, fix in Excel, and
// re-upload just to correct one bad field (his real example: a phone number
// that came back concatenated/duplicated, like "15088893321150888933211").
// Keyed by the same rowIndex used everywhere else in this file. Undefined
// fields mean "leave whatever the matching logic already produced alone" -
// this is a patch, not a full replacement of the row.
export type DatazappRowOverride = Partial<{
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip: string;
}>;

// Finalizes exactly the rows Mike's team kept checked in the review wizard -
// `includedRowIndexes` are positions in `rows` (same indexing
// previewDatazappAppend's `reviewRows[].rowIndex` used). Re-runs the same
// matching logic (deterministic from the file alone, nothing external to
// drift), builds the same standalone downloadable CSV as before (still
// useful - Mike's own words, "ready to upload wherever you need it, Suite
// Assist or anywhere else"), and ALSO writes the kept rows into `contacts`
// as list_assignment "appended_full_data" (see upsertAppendedContacts above
// for why this is no longer a no-DB-write operation). `overrides` (see
// DatazappRowOverride above) lets a row the matching logic got slightly
// wrong - a mangled phone number, a misspelled city - go out corrected
// without touching the underlying file or the matching logic itself.
export const finalizeDatazappAppend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      rows: DatazappRawRow[];
      includedRowIndexes: number[];
      overrides?: Record<number, DatazappRowOverride>;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const results = data.rows.map((row) => matchDatazappRow(row));
    const included = new Set(data.includedRowIndexes);

    const counts = emptyTierCounts();
    for (const r of results) counts[r.tier]++;

    const keptRows: DatazappKeptRow[] = [];
    results.forEach((r, rowIndex) => {
      const canKeep = (r.tier === "confirmed" || r.tier === "household") && included.has(rowIndex);
      if (!canKeep) return;
      const o = data.overrides?.[rowIndex];
      keptRows.push({
        first_name: o?.firstName ?? r.firstName,
        last_name: o?.lastName ?? r.lastName,
        email: o?.email ?? r.finalFields.email,
        phone: o?.phone ?? r.phone,
        address: o?.address ?? r.finalFields.address,
        address_2: r.finalFields.address_2,
        city: o?.city ?? r.finalFields.city,
        state: o?.state ?? r.finalFields.state,
        zip: o?.zip ?? r.finalFields.zip,
      });
    });

    const written = await upsertAppendedContacts(admin, data.clientId, keptRows, "appended_full_data");

    return {
      total: results.length,
      keptCount: keptRows.length,
      counts,
      csv: keptRows.length > 0 ? buildDatazappCsv(keptRows) : null,
      written,
    };
  });

// Stage 2 - "Email List" pass over whatever Stage 1 (above) didn't keep,
// added 2026-10-15 per Mike: "We should have a secondary screen where it has
// the remaining contacts to clean up next because we can still create an
// email list out of it... if there was an email appended it should be added
// in and we want to create a final list of people that have first name last
// name and email as bare fields."
//
// REVISED the same day, from Mike testing this live and getting a blank
// email list: the first version only ever offered each row's OWN original
// email, never DataZapp's appended one, for any row outside the
// confirmed/household tiers - trying to avoid attaching a mismatched
// identity's email to someone. Mike corrected that directly: "The people
// who direct tmail do not match DOES not mean we throw away their email
// because they will just go on email list... Just want to make sure that
// even if their direct amil did not match we dont remove them if they have
// an email and or phone here. We want them still included." So "usable
// email" here is now `originalEmail || dzEmail` for EVERY row not kept in
// Stage 1, regardless of tier - a mismatch/no_data row not being trustworthy
// enough for a mailing address doesn't mean its appended email is worthless
// too, same reasoning Mike already applied to the household tier's mailing
// address in Stage 1.
type DatazappEmailReviewRow = {
  rowIndex: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  originalTier: DatazappMatchTier;
};

function bestStage2Email(r: DatazappMatchResult): string {
  return r.originalEmail || r.dzEmail;
}

export const previewDatazappEmailList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; rows: DatazappRawRow[]; keptRowIndexes: number[] }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const results = data.rows.map((row) => matchDatazappRow(row));
    const kept = new Set(data.keptRowIndexes);

    // Visibility into what happens to everyone NOT on the email list below,
    // broken down by their Stage 1 tier - added per Mike: "What happens to
    // the bottom 2 rows of 275 and 287 people... I'd like to be able to see
    // the data on those." `remainingByTier` counts everyone not kept in
    // Stage 1, by tier; `noEmailByTier` is the subset of each that still had
    // no usable email at all (truly nothing to work with, not just withheld
    // out of caution).
    const remainingByTier = emptyTierCounts();
    const noEmailByTier = emptyTierCounts();

    const reviewRows: DatazappEmailReviewRow[] = [];
    results.forEach((r, rowIndex) => {
      if (kept.has(rowIndex)) return; // already on the Stage 1 "Appended Full Data" list
      remainingByTier[r.tier]++;
      const usableEmail = bestStage2Email(r);
      if (!usableEmail) {
        noEmailByTier[r.tier]++;
        return;
      }
      reviewRows.push({
        rowIndex,
        firstName: r.firstName,
        lastName: r.lastName,
        email: usableEmail,
        phone: r.phone,
        originalTier: r.tier,
      });
    });

    return { total: reviewRows.length, reviewRows, remainingByTier, noEmailByTier };
  });

function buildDatazappEmailCsv(rows: { first_name: string; last_name: string; email: string }[]): string {
  const headers = ["First Name", "Last Name", "Email"];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push([r.first_name, r.last_name, r.email].map(csvEscape).join(","));
  }
  return lines.join("\n");
}

// Same `overrides` mechanism as finalizeDatazappAppend above (same
// DatazappRowOverride type, same rowIndex keying) - a Stage 2 row can be
// edited the same way a Stage 1 row can, in the same client component.
export const finalizeDatazappEmailList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      rows: DatazappRawRow[];
      includedRowIndexes: number[];
      overrides?: Record<number, DatazappRowOverride>;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const results = data.rows.map((row) => matchDatazappRow(row));
    const included = new Set(data.includedRowIndexes);

    const keptRows: { first_name: string; last_name: string; email: string; phone: string }[] = [];
    results.forEach((r, rowIndex) => {
      const usableEmail = bestStage2Email(r);
      if (!included.has(rowIndex) || !usableEmail) return;
      const o = data.overrides?.[rowIndex];
      keptRows.push({
        first_name: o?.firstName ?? r.firstName,
        last_name: o?.lastName ?? r.lastName,
        email: o?.email ?? usableEmail,
        phone: o?.phone ?? r.phone,
      });
    });

    const written = await upsertAppendedContacts(
      admin,
      data.clientId,
      keptRows.map((r) => ({
        first_name: r.first_name,
        last_name: r.last_name,
        email: r.email,
        phone: r.phone,
        address: "",
        address_2: "",
        city: "",
        state: "",
        zip: "",
      })),
      "appended_email",
    );

    return {
      keptCount: keptRows.length,
      csv: keptRows.length > 0 ? buildDatazappEmailCsv(keptRows) : null,
      written,
    };
  });

// ============================================================================
// Export tab reorganization, 2026-10-15 - Mike's request: split the flat
// button list into "Marketable" (Full Direct Mail + Email/Phone, Email
// List, the two new Appended buckets above) and "Non-Marketable" (Incomplete,
// Nonqualified, Realtor Excluded, Business Excluded), plus a "combine all
// into one final database" button that dedupes across every Marketable
// bucket. The two new Appended scopes don't exist in the remote export-lists
// Edge Function at all (it predates this feature), and "final_full_contact"
// has the known URL-length-limit bug documented above
// isPrimaryReviewSurvivor - so this is a local export path covering exactly
// those scopes, reusing the exact same fetch helpers and (for
// final_full_contact) the exact same hoisted survivor/complete-record rules
// as getSoiListView's on-screen count, so the download can never disagree
// with what the screen shows again. Every OTHER scope on the Export tab
// (complete, email_list, incomplete, nonqualified, facebook_audience,
// realtor_excluded, business_excluded) is untouched - still the original
// exportSoiList calling the real remote Edge Function, since Mike never
// reported those broken and there's no reason to touch what works.
// ============================================================================

function buildContactsCsvV2(rows: SoiContactRow[]): string {
  const headers = [
    "first_name",
    "last_name",
    "address",
    "address_2",
    "city",
    "state",
    "zip",
    "email",
    "phone",
    "notes",
    "sources",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.first_name,
        r.last_name,
        r.address,
        r.address_2,
        r.city,
        r.state,
        r.zip,
        r.email,
        r.phone,
        r.notes,
        (r.sources ?? []).join("; "),
      ]
        .map((v) => csvEscape(v))
        .join(","),
    );
  }
  return lines.join("\n");
}

// Dedupes across the combined Marketable buckets for the new "combine all
// into one final database" button - mirrors process-upload's own stated
// matching priority (email, then phone, then name) as closely as a from-
// scratch reimplementation reasonably can without access to that function's
// source: this is Claude's own implementation of that priority, not a call
// into the real pipeline's dedupe, worth stating plainly rather than
// implying it's byte-identical. Same blank-fill-only merge philosophy as
// everywhere else in this file - the surviving row only ever gains fields
// it was missing, never loses or overwrites a real value it already had.
function dedupeContactRows(rows: SoiContactRow[]): SoiContactRow[] {
  const out: SoiContactRow[] = [];
  const byEmail = new Map<string, number>();
  const byPhone = new Map<string, number>();

  for (const row of rows) {
    const emailKey = (row.email ?? "").toLowerCase().trim();
    const phoneKey = (row.phone ?? "").replace(/\D/g, "");

    let existingIdx: number | undefined;
    if (emailKey && byEmail.has(emailKey)) existingIdx = byEmail.get(emailKey);
    else if (phoneKey && byPhone.has(phoneKey)) existingIdx = byPhone.get(phoneKey);

    if (existingIdx === undefined) {
      out.push({ ...row });
      const idx = out.length - 1;
      if (emailKey) byEmail.set(emailKey, idx);
      if (phoneKey) byPhone.set(phoneKey, idx);
      continue;
    }

    const survivor = out[existingIdx];
    if (!survivor) continue; // existingIdx always came from out.length - 1 above - unreachable in practice
    for (const field of CONTACT_MERGE_FIELDS) {
      if (!survivor[field] && row[field]) survivor[field] = row[field];
    }
    if (row.notes && !survivor.notes) survivor.notes = row.notes;
    survivor.sources = Array.from(new Set([...(survivor.sources ?? []), ...(row.sources ?? [])]));
    if (emailKey) byEmail.set(emailKey, existingIdx);
    if (phoneKey) byPhone.set(phoneKey, existingIdx);
  }

  return out;
}

// How many people on the final marketable database can't be mailed yet. Same
// population as the missing_mailing_address download and the combined export.
export const getMailingAddressGap = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);
    const all = await fetchFinalMarketableContacts(admin, data.clientId);
    return { total: all.length, missing: all.filter((c) => !hasMailingAddress(c)).length };
  });

export const exportSoiListLocal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      clientId: string;
      scope: "final_full_contact" | "appended_full_data" | "appended_email" | "combine_marketable" | "complete" | "email_list" | "incomplete" | "nonqualified" | "missing_mailing_address";
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const stamp = new Date().toISOString().slice(0, 10);

    if (data.scope === "missing_mailing_address") {
      const missing = (await fetchFinalMarketableContacts(admin, data.clientId)).filter((c) => !hasMailingAddress(c));
      return { files: { [`missing-mailing-address-${stamp}.csv`]: buildMissingAddressCsv(missing) }, count: missing.length };
    }

    if (data.scope === "complete" || data.scope === "email_list" || data.scope === "incomplete" || data.scope === "nonqualified") {
      const lists = data.scope === "complete" ? ["direct_mail", "email_phone"] : [data.scope];
      const groups = await Promise.all(lists.map((list) => fetchContactsWithFlags(admin, data.clientId, list, "primary")));
      const kept = groups.flat().filter(isPrimaryReviewSurvivor);
      return { files: { [`${data.scope}-kept-${stamp}.csv`]: buildContactsCsvV2(kept) }, count: kept.length };
    }

    if (data.scope === "appended_full_data" || data.scope === "appended_email") {
      const rows = await fetchContactsForList(admin, data.clientId, data.scope);
      const label = data.scope === "appended_full_data" ? "appended-full-data" : "appended-email";
      return { files: { [`${label}-${stamp}.csv`]: buildContactsCsvV2(rows) }, count: rows.length };
    }

    if (data.scope === "final_full_contact") {
      // "nonqualified" added 2026-10-15 - see the comment on getSoiListView's
      // own copy of this list above for why.
      const survivors = (await fetchReviewedContacts(admin, data.clientId)).filter(hasAllEightContactFields);
      return { files: { [`final-full-contact-${stamp}.csv`]: buildContactsCsvV2(survivors) }, count: survivors.length };
    }

    // combine_marketable
    // Fixed 2026-11-05 per Mike, after walking through the Needs Data /
    // Export flow together: "every contact on here makes the final lists
    // into marketable... whether we're getting data for them or not is not
    // relevant." Two real gaps closed here, both found while tracing through
    // exactly what this button pulls together. (1) direct_mail/email_phone/
    // email_list previously went straight through fetchContactsForList with
    // NO review-flag check at all - someone explicitly unchecked (removed)
    // during their review step was still slipping into the final marketable
    // database, since list_assignment alone doesn't track keep/remove.
    // (2) "incomplete" survivors (checked "keep" on the Incomplete review
    // step) were excluded from this list entirely - the ONLY way an
    // Incomplete contact ever reached Marketable was by being selected in
    // Needs Data, sent off to Datazap, and coming back through Append Data
    // as a brand-new appended_full_data/appended_email row. Mike doesn't
    // want that detour to be the only path: "just because they need data
    // doesn't mean they're not gonna be part of the final list... I want to
    // make sure that no matter what, every contact on here makes the final
    // lists into marketable." A kept Incomplete contact now belongs on the
    // final marketable list on its own, complete or not - getting data
    // appended for them (or edited in via the new pencil icon) is optional
    // enrichment layered on top, never a gate on whether they count.
    // Both gaps are closed the same way: direct_mail/email_phone/email_list/
    // incomplete all now go through the same isPrimaryReviewSurvivor check
    // every other export in this file already uses (fetchContactsWithFlags +
    // isPrimaryReviewSurvivor, same pair the final_full_contact branch above
    // already relies on), so "kept" means exactly the same thing everywhere
    // in the app, with no separate no-flag-check code path left anywhere.
    // appended_full_data/appended_email are unchanged - those rows only ever
    // exist because they were explicitly included at Append Data finalize
    // time, so there's no separate review flag to check for them.
    // This is also exactly what keeps "duplicates" (Mike's other worry) from
    // appearing when a kept Incomplete contact DOES later get appended: the
    // dedupeContactRows merge below matches by email then phone, so the
    // original (less complete) row and the later appended (more complete)
    // row collapse into one - blank-fill-only, never overwriting a real
    // value either side already had.
    const combined = await fetchFinalMarketableContacts(admin, data.clientId);
    return {
      files: { [`final-marketable-database-${stamp}.csv`]: buildContactsCsvV2(combined) },
      count: combined.length,
    };
  });

// ============================================================================
// Clean & Standardize — AI-assisted upload cleanup (2026-11-05)
//
// Mike's own words on what actually shows up in a real contacts export,
// most commonly a phone contacts dump or a Gmail contacts export (the
// messiest sources by far): "we see city name, state, zip, all in the
// address field... combined first name, last name into one field... It's
// really just a matter of having all kinds of just crap everywhere."
//
// The mapping step in database.tsx (guessColumnMapping et al) only ever
// matches COLUMN HEADERS to a canonical field - it has never touched what's
// actually sitting inside a cell. That's exactly where files like this fall
// apart: a single "Name" column with "Anna Gapasin Newport Rentals" or
// "Arthur Tyszka - KW" in it, or one "Address" column holding the full
// street + city + state + zip jammed together with no way to split it into
// the separate columns the real process-upload Edge Function (over in the
// separate SOI Builder project, not reachable from here) needs in order to
// mark a contact Marketable instead of Incomplete/Nonqualified.
//
// This runs from uploadOneFile in database.tsx, right after the existing
// header mapping is guessed and right before the file is handed to the real
// upload-file Edge Function - so by the time it reaches that already-working
// backend, it looks like a normal, already-separated export, and nothing
// downstream (the real segmentation/dedupe/completeness rules, which
// already exist and already work - see dedupe_stats/address_corrections on
// ProcessUploadReport above) has to change at all.
//
// Two different kinds of fix, split deliberately:
//   - Phone formatting and dropping an unambiguous international number is
//     fully mechanical (digit-counting, a "+" country-code prefix) - no AI
//     needed, instant, free, and always applied when a phone column exists.
//   - Splitting a combined name or a jammed-together address needs real
//     judgment (is "- KW" a brokerage tag or could it be part of someone's
//     actual name? is "92101" the zip or a stray apartment number?) - that
//     uses the same Claude API this app already calls for content
//     generation (callClaude, imported from marketing.ts), sent in small
//     batches so a file with thousands of rows still finishes in a
//     reasonable time. It is DELIBERATELY NARROW: it only runs on a column
//     when the file genuinely has nothing better - i.e. only when there's a
//     combined full_name column and NO separate first_name/last_name
//     columns, and only when there's an address column but NONE of
//     city/state/zip are already their own columns. A file that already has
//     proper separate columns (the normal case for most real CRM exports)
//     is left completely alone, untouched, no AI call made.
//
// Deliberately conservative on the one truly destructive action (dropping a
// contact entirely for being international): only an unambiguous "+"
// followed by a non-"1" country code triggers it. A malformed or
// too-short/too-long domestic number is left exactly as it was rather than
// guessed at and possibly deleted - this step is supposed to recover data
// that would otherwise be lost, not lose more of it on a shaky heuristic.
// ============================================================================

export type ContactCleanupReport = {
  namesCleaned: number;
  addressesSplit: number;
  phonesFormatted: number;
  internationalRemoved: number;
  phonesRecoveredFromNotes: number;
};

// A clear "+" followed by a digit that isn't "1" is the only signal this
// trusts enough to delete a whole contact over (Mike's explicit example:
// "+91"). A "+1" number, even written with 11 digits total, is just a
// US/Canada number with its country code spelled out and gets formatted
// normally below instead of flagged.
function isUnambiguouslyInternational(raw: string): boolean {
  const match = /^\s*\+(\d)/.exec(raw);
  if (!match) return false;
  return match[1] !== "1";
}

function normalizePhone(raw: string): { formatted: string; isInternational: boolean; wasFormatted: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { formatted: "", isInternational: false, wasFormatted: false };
  if (isUnambiguouslyInternational(trimmed)) {
    return { formatted: trimmed, isInternational: true, wasFormatted: false };
  }
  const digits = trimmed.replace(/\D/g, "");
  let core = digits;
  if (core.length === 11 && core.startsWith("1")) core = core.slice(1);
  if (core.length === 10) {
    const formatted = `(${core.slice(0, 3)}) ${core.slice(3, 6)}-${core.slice(6)}`;
    return { formatted, isInternational: false, wasFormatted: formatted !== trimmed };
  }
  // Anything else (too short, too long with no clear "+" country code, a
  // stray extension, etc.) - leave it exactly as it was rather than guess.
  return { formatted: trimmed, isInternational: false, wasFormatted: false };
}

// ----------------------------------------------------------------------
// Phone numbers trapped in a free-text Notes field. Added 2026-11-27 per
// Mike, looking at real exports (the "Sean Buffine FInal" / O'Donnell list)
// where the Phone column is blank but the Notes column has something like
// "PHONE NUMBER--PRIMARY: 760-468-5482 Randy OTHER PHONE #1: 760-420-5625
// Martha" - a note written once for a couple, sitting on only ONE of their
// two contact rows. The trailing word after a number (when there is
// exactly one number in that callout) is read as a first name saying who
// that number actually belongs to - which is very often NOT the row it's
// sitting on. parsePhoneTagsFromNotes pulls out {phone, nameTag, isPrimary}
// for every "PHONE NUMBER--PRIMARY:" / "OTHER PHONE #<n>:" callout in one
// notes string; recoverPhonesFromNotesRows then uses those tags across a
// whole batch of rows at once: first to fill in a row's OWN blank phone
// from a tag matching ITS OWN first name (or an untagged PRIMARY callout,
// which in every real example is the row owner's own number), then, for
// anyone still blank, by checking every OTHER row at the SAME address for a
// tag matching THIS row's first name (Martha's blank phone gets filled from
// the "Martha" tag sitting inside Randy's notes, because they share an
// address). Two deliberately conservative calls: a callout with more than
// one number in it (slash-separated alternates) never gets a name tag at
// all, even if one follows - with two candidates and one name there's no
// way to tell which number it means, and a silent wrong guess on a shared
// household phone is worse than leaving that one blank; and this never
// touches the Notes column itself, only ever fills an EMPTY Phone field -
// same blank-fill-only rule as everywhere else in this file.
const PHONE_MARKER_RE = /PHONE NUMBER--PRIMARY:|OTHER PHONE #\d+:/gi;
const PHONE_NUMBER_RE_G = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;

type NotesPhoneTag = { phone: string; nameTag: string | null; isPrimary: boolean };

function parsePhoneTagsFromNotes(notes: string | null | undefined): NotesPhoneTag[] {
  if (!notes) return [];
  const markers = [...notes.matchAll(PHONE_MARKER_RE)];
  if (markers.length === 0) return [];
  const tags: NotesPhoneTag[] = [];
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    if (!marker) continue;
    const next = markers[i + 1];
    const start = (marker.index ?? 0) + marker[0].length;
    const end = next ? (next.index ?? notes.length) : notes.length;
    const segment = notes.slice(start, end).trim();
    const numberMatches = [...segment.matchAll(PHONE_NUMBER_RE_G)];
    const firstNumber = numberMatches[0];
    if (!firstNumber) continue;
    const normalized = normalizePhone(firstNumber[0]);
    if (normalized.isInternational || !normalized.formatted) continue;
    let rest = segment;
    for (const m of numberMatches) rest = rest.split(m[0]).join(" ");
    rest = rest.replace(/[/,]/g, " ").replace(/\s+/g, " ").trim();
    // Only a single clean word, and only when there was exactly one number
    // in this callout - see the ambiguity note above.
    const nameTag = numberMatches.length === 1 && /^[A-Za-z][A-Za-z'.-]{1,24}$/.test(rest) ? rest : null;
    tags.push({ phone: normalized.formatted, nameTag, isPrimary: /PRIMARY/i.test(marker[0]) });
  }
  return tags;
}

type NotesPhoneItem<K> = {
  key: K;
  firstName: string | null | undefined;
  phone: string | null | undefined;
  notes: string | null | undefined;
  address: string | null | undefined;
  city: string | null | undefined;
  state: string | null | undefined;
  zip: string | null | undefined;
};

// Generic over the "key" used to identify a row (a row index for a freshly
// uploaded CSV, a contact id for an existing database backfill) so both
// cleanContactRows below and the one-time backfill action can share this
// exact same matching logic rather than two versions drifting apart.
function recoverPhonesFromNotesRows<K>(items: NotesPhoneItem<K>[]): Map<K, string> {
  const addrOf = (it: NotesPhoneItem<K>) =>
    [it.address, it.city, it.state, it.zip].map((v) => (v ?? "").trim().toLowerCase()).join("|");

  const ownByKey = new Map<K, string | null>();
  const byAddress = new Map<string, { phone: string; nameTag: string }[]>();

  for (const it of items) {
    const tags = parsePhoneTagsFromNotes(it.notes);
    if (tags.length === 0) {
      ownByKey.set(it.key, null);
      continue;
    }
    const ownFirst = (it.firstName ?? "").trim().toLowerCase();
    let ownPhone: string | null = null;
    const others: { phone: string; nameTag: string }[] = [];
    for (const tag of tags) {
      const matchesOwn = !!ownFirst && !!tag.nameTag && tag.nameTag.trim().toLowerCase() === ownFirst;
      const untaggedPrimary = tag.isPrimary && !tag.nameTag;
      if (!ownPhone && (matchesOwn || untaggedPrimary)) {
        ownPhone = tag.phone;
      } else if (tag.nameTag) {
        others.push({ phone: tag.phone, nameTag: tag.nameTag.trim().toLowerCase() });
      }
    }
    ownByKey.set(it.key, ownPhone);
    if (others.length > 0) {
      const addrKey = addrOf(it);
      if (addrKey.replace(/\|+/g, "") !== "") {
        const list = byAddress.get(addrKey) ?? [];
        list.push(...others);
        byAddress.set(addrKey, list);
      }
    }
  }

  const result = new Map<K, string>();
  for (const it of items) {
    if ((it.phone ?? "").trim()) continue;
    let found = ownByKey.get(it.key) ?? null;
    if (!found) {
      const ownFirst = (it.firstName ?? "").trim().toLowerCase();
      const addrKey = addrOf(it);
      if (ownFirst && addrKey.replace(/\|+/g, "") !== "") {
        const match = byAddress.get(addrKey)?.find((c) => c.nameTag === ownFirst);
        if (match) found = match.phone;
      }
    }
    if (found) result.set(it.key, found);
  }
  return result;
}
// ----------------------------------------------------------------------

// Claude is told to reply with ONLY a JSON array, but this strips a
// markdown code fence defensively in case it wraps the answer in one
// anyway - a parse failure here just means that one batch's rows come back
// uncleaned (the caller falls back to the original raw value), not that the
// whole upload fails.
function parseJsonArray(raw: string): unknown[] {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const parsed: unknown = JSON.parse(stripped);
  if (!Array.isArray(parsed)) throw new Error("Expected a JSON array");
  return parsed;
}

function chunkRows<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function cleanNameBatch(
  apiKey: string,
  items: { i: number; raw: string }[],
): Promise<Map<number, { first: string; last: string }>> {
  const out = new Map<number, { first: string; last: string }>();
  if (items.length === 0) return out;
  const prompt = `You are cleaning a "name" column exported from someone's phone contacts or a CRM, for a real estate marketing database. Each entry below should just be one person's first and last name - but these exports are messy: some have a company or brokerage name tacked on ("Anna Gapasin Newport Rentals"), a role tag ("Arthur Tyszka - KW", "Danielle Genovese - Cell"), or other junk mixed in with the real name.

Split each entry into a first name and a last name, with any of that junk removed. Rules:
- Never invent a name that isn't in the text.
- If the entry is clearly a business/company with no personal name in it at all, return "" for both first and last.
- Keep a real suffix (Jr, Sr, II, III) attached to the last name.
- If there are multiple people in one entry (e.g. "John & Jane Smith"), just use the first person named.
- When in doubt about whether something is part of the name or junk, prefer keeping it attached to the name rather than guessing it should be removed.

Reply with ONLY a JSON array, no markdown, no explanation. Each item: {"i": <number>, "first": "<first name>", "last": "<last name>"}.

Input:
${JSON.stringify(items)}`;
  try {
    const raw = await callClaude(apiKey, prompt, 4000);
    const parsed = parseJsonArray(raw) as { i?: number; first?: string; last?: string }[];
    for (const p of parsed) {
      if (typeof p.i !== "number") continue;
      out.set(p.i, { first: (p.first ?? "").trim(), last: (p.last ?? "").trim() });
    }
  } catch {
    // Leave this batch unmapped - the caller falls back to the original
    // raw value for any row with no entry in this map.
  }
  return out;
}

async function cleanAddressBatch(
  apiKey: string,
  items: { i: number; raw: string }[],
): Promise<Map<number, { address: string; city: string; state: string; zip: string }>> {
  const out = new Map<number, { address: string; city: string; state: string; zip: string }>();
  if (items.length === 0) return out;
  const prompt = `You are splitting a single "address" column from a contacts export into separate Address, City, State, and ZIP fields for a US CRM import. These fields often jam the street address, city, state, and zip together in one line, sometimes with a junk prefix like "Home" or "Home:" in front of the street address.

For each entry, split out the street address (just the street number and name, no city/state/zip, with any "Home"-type prefix removed), city, state (use the two-letter abbreviation), and zip code.

If you can't confidently tell what a part is, leave that specific part as an empty string rather than guessing - a wrong guess is worse than a blank field.

Reply with ONLY a JSON array, no markdown, no explanation. Each item: {"i": <number>, "address": "<street address>", "city": "<city>", "state": "<state>", "zip": "<zip>"}.

Input:
${JSON.stringify(items)}`;
  try {
    const raw = await callClaude(apiKey, prompt, 4000);
    const parsed = parseJsonArray(raw) as {
      i?: number;
      address?: string;
      city?: string;
      state?: string;
      zip?: string;
    }[];
    for (const p of parsed) {
      if (typeof p.i !== "number") continue;
      out.set(p.i, {
        address: (p.address ?? "").trim(),
        city: (p.city ?? "").trim(),
        state: (p.state ?? "").trim(),
        zip: (p.zip ?? "").trim(),
      });
    }
  } catch {
    // Same fallback as cleanNameBatch.
  }
  return out;
}

// Runs a batch of independent async calls with the same bounded-concurrency
// pattern already used above for the bulk contact updates (see the "Bounded
// concurrency rather than one giant Promise.all" comment on the appended-data
// merge) - 4 at a time keeps a file with thousands of rows finishing in a
// reasonable time without firing dozens of Claude calls simultaneously.
async function runBatched<T>(calls: (() => Promise<T>)[]): Promise<T[]> {
  const results: T[] = [];
  for (let i = 0; i < calls.length; i += 4) {
    results.push(...(await Promise.all(calls.slice(i, i + 4).map((fn) => fn()))));
  }
  return results;
}

export const cleanContactRows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { rows: Record<string, string>[]; mapping: Record<string, string> }) => data)
  .handler(
    async ({
      data,
    }): Promise<{ rows: Record<string, string>[]; mapping: Record<string, string>; report: ContactCleanupReport }> => {
      const report: ContactCleanupReport = {
        namesCleaned: 0,
        addressesSplit: 0,
        phonesFormatted: 0,
        internationalRemoved: 0,
        phonesRecoveredFromNotes: 0,
      };
      let rows = data.rows.map((r) => ({ ...r }));
      const mapping = { ...data.mapping };

      // Phone: always applied when a phone column exists - mechanical, no
      // AI needed. Runs before the name/address AI steps below so those
      // only ever process rows that are actually going to survive.
      const phoneKey = mapping["phone"];
      if (phoneKey) {
        const kept: Record<string, string>[] = [];
        for (const row of rows) {
          const result = normalizePhone(row[phoneKey] ?? "");
          if (result.isInternational) {
            report.internationalRemoved++;
            continue;
          }
          if (result.wasFormatted) report.phonesFormatted++;
          row[phoneKey] = result.formatted;
          kept.push(row);
        }
        rows = kept;
      }

      const anthropicKey = process.env["ANTHROPIC_API_KEY"];

      // Name: was gated on "the file has NO first_name/last_name columns at
      // all" - but a real export (a Gmail contacts CSV in particular) can
      // have those columns recognized AND still be blank on a given row,
      // with the only usable name sitting in a combined full_name-ish
      // column for that same row. Mike's own screenshot showed exactly this
      // (a combined address slipping through) for the same reason on the
      // address side below - so both are now judged ROW BY ROW: only a row
      // that's actually missing a first or last name gets sent to the AI,
      // and a row that already has both is left completely untouched, no
      // AI call made for it.
      const firstNameKey = mapping["first_name"];
      const lastNameKey = mapping["last_name"];
      const fullNameKey = mapping["full_name"];
      if (anthropicKey && fullNameKey) {
        const existingFirst = (row: Record<string, string>) => (firstNameKey ? (row[firstNameKey] ?? "").trim() : "");
        const existingLast = (row: Record<string, string>) => (lastNameKey ? (row[lastNameKey] ?? "").trim() : "");
        const items = rows
          .map((row, i) => ({
            i,
            raw: (row[fullNameKey] ?? "").trim(),
            needsHelp: !existingFirst(row) || !existingLast(row),
          }))
          .filter((item) => item.raw && item.needsHelp);
        if (items.length > 0) {
          const batches = chunkRows(
            items.map(({ i, raw }) => ({ i, raw })),
            50,
          ).map((b) => () => cleanNameBatch(anthropicKey, b));
          const maps = await runBatched(batches);
          const merged = new Map<number, { first: string; last: string }>();
          for (const m of maps) for (const [k, v] of m) merged.set(k, v);
          rows.forEach((row, i) => {
            const first = existingFirst(row);
            const last = existingLast(row);
            if (first && last) {
              // Already complete on this row - leave it exactly as it was.
              row["__clean_first_name"] = first;
              row["__clean_last_name"] = last;
              return;
            }
            const result = merged.get(i);
            if (result) {
              row["__clean_first_name"] = first || result.first;
              row["__clean_last_name"] = last || result.last;
              report.namesCleaned++;
            } else {
              // Nothing to fill in from (blank full_name too, or that batch
              // failed) - keep whatever partial value already existed
              // rather than losing it.
              row["__clean_first_name"] = first || row[fullNameKey] || "";
              row["__clean_last_name"] = last;
            }
          });
          mapping["first_name"] = "__clean_first_name";
          mapping["last_name"] = "__clean_last_name";
        }
      }

      // Address: same row-by-row fix as names above, for the same reason -
      // a file can have real City/State/Zip columns that are only
      // populated for SOME rows, with the rest jammed into the address
      // field. Only a row actually missing one of city/state/zip gets sent
      // to the AI; a row that's already complete is left untouched.
      const cityKey = mapping["city"];
      const stateKey = mapping["state"];
      const zipKey = mapping["zip"];
      const addressKey = mapping["address"];
      if (anthropicKey && addressKey) {
        const existingCity = (row: Record<string, string>) => (cityKey ? (row[cityKey] ?? "").trim() : "");
        const existingState = (row: Record<string, string>) => (stateKey ? (row[stateKey] ?? "").trim() : "");
        const existingZip = (row: Record<string, string>) => (zipKey ? (row[zipKey] ?? "").trim() : "");
        const items = rows
          .map((row, i) => ({
            i,
            raw: (row[addressKey] ?? "").trim(),
            needsHelp: !existingCity(row) || !existingState(row) || !existingZip(row),
          }))
          .filter((item) => item.raw && item.needsHelp);
        if (items.length > 0) {
          const batches = chunkRows(
            items.map(({ i, raw }) => ({ i, raw })),
            50,
          ).map((b) => () => cleanAddressBatch(anthropicKey, b));
          const maps = await runBatched(batches);
          const merged = new Map<number, { address: string; city: string; state: string; zip: string }>();
          for (const m of maps) for (const [k, v] of m) merged.set(k, v);
          rows.forEach((row, i) => {
            const city = existingCity(row);
            const state = existingState(row);
            const zip = existingZip(row);
            const result = merged.get(i);
            if (city && state && zip) {
              // Already complete on this row - keep the address field as-is
              // too, since it wasn't sent to the AI at all.
              row["__clean_address"] = row[addressKey] ?? "";
              row["__clean_city"] = city;
              row["__clean_state"] = state;
              row["__clean_zip"] = zip;
              return;
            }
            if (result) {
              row["__clean_address"] = result.address || (row[addressKey] ?? "");
              row["__clean_city"] = city || result.city;
              row["__clean_state"] = state || result.state;
              row["__clean_zip"] = zip || result.zip;
              report.addressesSplit++;
            } else {
              row["__clean_address"] = row[addressKey] ?? "";
              row["__clean_city"] = city;
              row["__clean_state"] = state;
              row["__clean_zip"] = zip;
            }
          });
          mapping["address"] = "__clean_address";
          mapping["city"] = "__clean_city";
          mapping["state"] = "__clean_state";
          mapping["zip"] = "__clean_zip";
        }
      }

      // Phone trapped in notes: mechanical, no AI needed. Runs last so it
      // reads off the BEST available first_name/address/city/state/zip -
      // the "__clean_*" versions above when the AI steps ran, the original
      // columns otherwise. See recoverPhonesFromNotesRows' own comment for
      // the full matching logic (own name tag first, then the same tag on
      // a different row at the same address).
      const notesKeyForPhones = mapping["notes"];
      if (notesKeyForPhones) {
        const effectivePhoneKey = phoneKey || "__notes_phone";
        const firstNameKeyNow = mapping["first_name"];
        const addressKeyNow = mapping["address"];
        const cityKeyNow = mapping["city"];
        const stateKeyNow = mapping["state"];
        const zipKeyNow = mapping["zip"];
        const items = rows.map((row, i) => ({
          key: i,
          firstName: firstNameKeyNow ? row[firstNameKeyNow] : "",
          phone: row[effectivePhoneKey],
          notes: row[notesKeyForPhones],
          address: addressKeyNow ? row[addressKeyNow] : "",
          city: cityKeyNow ? row[cityKeyNow] : "",
          state: stateKeyNow ? row[stateKeyNow] : "",
          zip: zipKeyNow ? row[zipKeyNow] : "",
        }));
        const recovered = recoverPhonesFromNotesRows(items);
        if (recovered.size > 0) {
          for (const [i, phone] of recovered) {
            const row = rows[i];
            if (row) row[effectivePhoneKey] = phone;
          }
          report.phonesRecoveredFromNotes = recovered.size;
          if (!phoneKey) mapping["phone"] = effectivePhoneKey;
        }
      }

      return { rows, mapping, report };
    },
  );

// One-time cleanup for contacts that were already uploaded BEFORE the
// notes-phone recovery step above existed (every client's existing
// database, not just new uploads going forward). Re-fetches everyone this
// client has, runs the exact same recoverPhonesFromNotesRows matching used
// in cleanContactRows above (so the two never drift apart), and updates
// ONLY the phone column on whoever gets a match - never touches notes,
// never touches anyone who already has a phone. Mike's call, 2026-11-27:
// run this once per client rather than some blind global migration, same
// human-in-the-loop spirit as every other admin action on this page.
export const recoverPhonesFromNotesForClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => data)
  .handler(async ({ data, context }): Promise<{ scanned: number; recovered: number }> => {
    const admin = getSoiAdminClient();
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireClientAccess(admin, email, context.userId, data.clientId);

    const existing = await fetchAllContactsForClient(admin, data.clientId);
    const items = existing.map((c) => ({
      key: c.id,
      firstName: c.first_name,
      phone: c.phone,
      notes: c.notes,
      address: c.address,
      city: c.city,
      state: c.state,
      zip: c.zip,
    }));
    const recovered = recoverPhonesFromNotesRows(items);

    const updates: Promise<unknown>[] = [];
    for (const [id, phone] of recovered) {
      updates.push(
        Promise.resolve(admin.from("contacts").update({ phone }).eq("id", id)).then(({ error }) => {
          if (error) throw error;
        }),
      );
    }
    // Same bounded-concurrency reasoning as upsertAppendedContacts above.
    for (let i = 0; i < updates.length; i += 25) {
      await Promise.all(updates.slice(i, i + 25));
    }

    return { scanned: existing.length, recovered: recovered.size };
  });
