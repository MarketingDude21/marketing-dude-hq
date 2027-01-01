/** Accept a Drive folder link without changing the existing stored ID format. */
export function normalizeDriveFolderInput(input: string): string {
  const value = input.trim();
  if (/^[\w-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "drive.google.com") throw new Error();
    const id = url.pathname.match(/\/folders\/([\w-]+)(?:\/|$)/)?.[1]
      ?? (url.pathname === "/open" ? url.searchParams.get("id") : null);
    if (id && /^[\w-]+$/.test(id)) return id;
  } catch { /* Show one actionable message for any invalid input. */ }
  throw new Error("Paste a Google Drive folder link or folder ID, not an individual video link.");
}

export function driveFolderUrl(input: string): string | null {
  try {
    return `https://drive.google.com/drive/folders/${normalizeDriveFolderInput(input)}`;
  } catch { return null; }
}

/** An admin-assigned folder opts this client into long-form editing. */
export function hasProductionFolder(folderId: string | null | undefined): boolean {
  return Boolean(folderId?.trim() && driveFolderUrl(folderId));
}