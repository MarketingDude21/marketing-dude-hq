import { z } from "zod";

export const publicMediaActionSchema = z.object({
  token: z.string().uuid(),
  mediaId: z.string().uuid(),
  action: z.enum(["notes", "used", "restore", "delete"]),
  notes: z.string().max(500).optional(),
});

export function publicMediaUpdate(action: "notes" | "used" | "restore", notes = "", now = new Date().toISOString()) {
  if (action === "notes") return { notes: notes.trim() || null, updated_at: now };
  return { status: action === "used" ? "used" : "available", used_at: action === "used" ? now : null, used_in_post_id: null };
}

export function requirePublicMediaOwner(owner: string | undefined, agentId: string) {
  if (!owner || owner !== agentId) throw new Error("Media not found for this client.");
}