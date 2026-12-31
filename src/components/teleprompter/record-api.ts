// One set of calls for the record flow, backed either by the review link's
// token or by the signed-in user. The flow itself never knows which.
import {
  confirmMyTakeUpload,
  confirmPublicTakeUpload,
  deleteMyTake,
  deletePublicTake,
  getMyRecordScript,
  getPublicRecordScript,
  listMyRecordScripts,
  listPublicRecordScripts,
  refreshMyTakeUpload,
  refreshPublicTakeUpload,
  sendMyOrder,
  sendPublicOrder,
  startMyTakeUpload,
  startPublicTakeUpload,
} from "@/lib/video-orders.functions";
import type { RecordContext, SentOrder, TakeInput } from "@/lib/video-orders.server";
import type { UploadTicket } from "@/lib/take-upload";

export type RecordApi = {
  listScripts: () => Promise<RecordContext>;
  getScript: (postId: string) => Promise<{ id: string; title: string; month: string | null; content: string }>;
  startTake: (input: TakeInput) => Promise<UploadTicket>;
  refreshTake: (fileId: string) => Promise<UploadTicket>;
  confirmTake: (fileId: string) => Promise<{ uploaded: boolean; reason?: string }>;
  deleteTake: (fileId: string) => Promise<unknown>;
  sendOrder: (input: { submissionId: string; postId: string; fileIds: string[]; notes: string }) => Promise<SentOrder>;
};

export function reviewLinkRecordApi(token: string): RecordApi {
  return {
    listScripts: () => listPublicRecordScripts({ data: { token } }),
    getScript: (postId) => getPublicRecordScript({ data: { token, postId } }),
    startTake: (input) => startPublicTakeUpload({ data: { token, ...input } }),
    refreshTake: (fileId) => refreshPublicTakeUpload({ data: { token, fileId } }),
    confirmTake: (fileId) => confirmPublicTakeUpload({ data: { token, fileId } }),
    deleteTake: (fileId) => deletePublicTake({ data: { token, fileId } }),
    sendOrder: (input) => sendPublicOrder({ data: { token, ...input } }),
  };
}

export function signedInRecordApi(agentId: string): RecordApi {
  return {
    listScripts: () => listMyRecordScripts({ data: { agentId } }),
    getScript: (postId) => getMyRecordScript({ data: { agentId, postId } }),
    startTake: (input) => startMyTakeUpload({ data: { agentId, ...input } }),
    refreshTake: (fileId) => refreshMyTakeUpload({ data: { agentId, fileId } }),
    confirmTake: (fileId) => confirmMyTakeUpload({ data: { agentId, fileId } }),
    deleteTake: (fileId) => deleteMyTake({ data: { agentId, fileId } }),
    sendOrder: (input) => sendMyOrder({ data: { agentId, ...input } }),
  };
}
