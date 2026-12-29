import type { SupabaseClient } from "@supabase/supabase-js";
import { qualifiesForIncomplete } from "@/lib/soi-name-quality";

const PAGE_SIZE = 1000;
const UPDATE_CHUNK = 200;

// Runs after the sorting service: anyone it left on Non-qualified who has a
// real first and last name plus a phone and/or email moves to Incomplete.
// Both lists are check-to-keep, so a saved Keep choice travels with the
// contact. Returns how many contacts moved.
export async function moveQualifiedContactsToIncomplete(admin: SupabaseClient, clientId: string): Promise<number> {
  const moveIds: string[] = [];
  let lastId: string | null = null;
  for (;;) {
    let query = admin
      .from("contacts")
      .select("id, first_name, last_name, phone, email")
      .eq("client_id", clientId)
      .eq("list_assignment", "nonqualified")
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (lastId) query = query.gt("id", lastId);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as {
      id: string;
      first_name: string | null;
      last_name: string | null;
      phone: string | null;
      email: string | null;
    }[];
    for (const row of rows) if (qualifiesForIncomplete(row)) moveIds.push(row.id);
    const last = rows[rows.length - 1];
    if (!last || rows.length < PAGE_SIZE) break;
    lastId = last.id;
  }

  for (let i = 0; i < moveIds.length; i += UPDATE_CHUNK) {
    const { error } = await admin
      .from("contacts")
      .update({ list_assignment: "incomplete" })
      .in("id", moveIds.slice(i, i + UPDATE_CHUNK))
      .eq("client_id", clientId)
      .eq("list_assignment", "nonqualified");
    if (error) throw error;
  }
  return moveIds.length;
}
