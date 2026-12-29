import type { SupabaseClient } from "@supabase/supabase-js";
import { decideList, type RuleContact } from "@/lib/soi-list-rules";

const PAGE_SIZE = 1000;
const CHUNK = 200;
const REVIEW_LISTS = ["direct_mail", "email_phone", "email_list", "incomplete", "nonqualified"];

export type ListRuleResult = { moved: Record<string, number>; renamed: number; listDelta: Record<string, number> };

// Runs after the sorting service and applies the owner's list rules
// (soi-list-rules.ts) to everyone on the five review lists. Safe to run
// again: a second pass changes nothing.
export async function applyListRules(admin: SupabaseClient, clientId: string): Promise<ListRuleResult> {
  const moves = new Map<string, string[]>();
  const clearChecks: string[] = [];
  const renames: { id: string; first_name: string; last_name: string; notes: string | null }[] = [];
  const result: ListRuleResult = { moved: {}, renamed: 0, listDelta: {} };

  let lastId: string | null = null;
  for (;;) {
    let query = admin
      .from("contacts")
      .select("id, first_name, last_name, email, phone, notes, list_assignment")
      .eq("client_id", clientId)
      .in("list_assignment", REVIEW_LISTS)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (lastId) query = query.gt("id", lastId);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as (RuleContact & { id: string })[];
    for (const row of rows) {
      const decision = decideList(row);
      if (!decision?.changed) continue;
      const from = row.list_assignment ?? "";
      if (decision.list_assignment !== from) {
        const key = `${from}>${decision.list_assignment}`;
        moves.set(key, [...(moves.get(key) ?? []), row.id]);
        result.moved[key] = (result.moved[key] ?? 0) + 1;
        result.listDelta[from] = (result.listDelta[from] ?? 0) - 1;
        result.listDelta[decision.list_assignment] = (result.listDelta[decision.list_assignment] ?? 0) + 1;
        if (decision.clearCheck) clearChecks.push(row.id);
      }
      if (decision.first_name !== (row.first_name ?? "") || decision.last_name !== (row.last_name ?? "")) {
        renames.push({ id: row.id, first_name: decision.first_name, last_name: decision.last_name, notes: decision.notes });
      }
    }
    const last = rows[rows.length - 1];
    if (!last || rows.length < PAGE_SIZE) break;
    lastId = last.id;
  }

  // Checkmarks first: if a later step fails, a contact still on Most Complete
  // with its "remove" check cleared is kept, never silently lost or revived.
  for (let i = 0; i < clearChecks.length; i += CHUNK) {
    const { error } = await admin
      .from("review_flags")
      .delete()
      .in("contact_id", clearChecks.slice(i, i + CHUNK))
      .eq("review_type", "primary");
    if (error) throw error;
  }

  for (const [key, ids] of moves) {
    const [from = "", to = ""] = key.split(">");
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { error } = await admin
        .from("contacts")
        .update({ list_assignment: to })
        .in("id", ids.slice(i, i + CHUNK))
        .eq("client_id", clientId)
        .eq("list_assignment", from);
      if (error) throw error;
    }
  }

  for (let i = 0; i < renames.length; i += 10) {
    const results = await Promise.all(
      renames.slice(i, i + 10).map(({ id, ...fields }) => admin.from("contacts").update(fields).eq("id", id).eq("client_id", clientId)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
  }
  result.renamed = renames.length;
  return result;
}
