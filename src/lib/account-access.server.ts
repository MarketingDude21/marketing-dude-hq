import { accountLockMessage } from "./account-access";
import { loadVerifiedAccountAccess } from "./stripe-access.server";

export async function assertActiveAccount(userId: string): Promise<void> {
  const access = await loadVerifiedAccountAccess(userId);
  if (!access) throw new Error("Your account isn't set up yet. Contact Your Marketing Dude.");
  if (access.locked) throw new Error(accountLockMessage(access));
}
