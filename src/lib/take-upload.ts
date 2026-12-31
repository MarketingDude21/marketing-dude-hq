// Sends one video to the private recordings bucket with a resumable upload,
// using an upload token the server minted for exactly one path. Browser-only.
import * as tus from "tus-js-client";
import { TUS_CHUNK_BYTES, UPLOAD_RETRY_DELAYS_MS } from "@/lib/video-orders";

export type UploadTicket = { fileId: string; bucket: string; path: string; uploadToken: string };

export class UploadRejected extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function pushToStorage(input: {
  blob: Blob;
  ticket: UploadTicket;
  mimeType: string;
  onProgress: (fraction: number) => void;
}): Promise<void> {
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/$/, "");
  const key = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "");
  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(input.blob, {
      endpoint: `${base}/storage/v1/upload/resumable/sign`,
      retryDelays: UPLOAD_RETRY_DELAYS_MS,
      headers: { "x-signature": input.ticket.uploadToken, "x-upsert": "true", apikey: key },
      // Supabase requires exactly 6 MB for every chunk but the last.
      chunkSize: TUS_CHUNK_BYTES,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      // A restart always begins again from the phone's own copy with a fresh token.
      storeFingerprintForResuming: false,
      metadata: {
        bucketName: input.ticket.bucket,
        objectName: input.ticket.path,
        contentType: input.mimeType,
        cacheControl: "3600",
      },
      onError: (error) => {
        const status = (error as tus.DetailedError).originalResponse?.getStatus() ?? 0;
        reject(status >= 400 && status < 500 ? new UploadRejected(error.message, status) : error);
      },
      onProgress: (sent, total) => input.onProgress(total ? sent / total : 0),
      onSuccess: () => resolve(),
    });
    upload.start();
  });
}

type UploadSteps = {
  start: () => Promise<UploadTicket>;
  refresh: (fileId: string) => Promise<UploadTicket>;
  confirm: (fileId: string) => Promise<{ uploaded: boolean; reason?: string }>;
};

// Start (or pick up) one upload, and only report success once the server has
// checked the stored file. A token the storage service no longer accepts (they
// expire after two hours) is replaced once and the upload starts over.
export async function uploadAndConfirm(input: {
  blob: Blob;
  mimeType: string;
  fileId: string | null;
  steps: UploadSteps;
  onFileId: (fileId: string) => Promise<void> | void;
  onProgress: (fraction: number) => void;
}): Promise<string> {
  let ticket: UploadTicket | null = null;
  if (input.fileId) {
    try {
      if ((await input.steps.confirm(input.fileId)).uploaded) return input.fileId;
      ticket = await input.steps.refresh(input.fileId);
    } catch {
      ticket = null;
    }
  }
  if (!ticket) {
    ticket = await input.steps.start();
    await input.onFileId(ticket.fileId);
  }
  const push = (t: UploadTicket) => pushToStorage({ blob: input.blob, ticket: t, mimeType: input.mimeType, onProgress: input.onProgress });
  try {
    await push(ticket);
  } catch (e) {
    if (!(e instanceof UploadRejected)) throw e;
    ticket = await input.steps.refresh(ticket.fileId);
    await push(ticket);
  }
  const result = await input.steps.confirm(ticket.fileId);
  if (!result.uploaded) throw new Error(result.reason ?? "The video didn't finish uploading.");
  return ticket.fileId;
}
