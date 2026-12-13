// Which photos, videos and Drive files go back to "available" when content is
// deleted. Rule (Mike, 2026-12-13): deleting content starts that content over,
// so nothing it used stays locked; media still attached to content that
// remains keeps its place.
export type PostMediaRefs = { mediaIds: string[]; driveFileIds: string[] };

export function mediaToRelease(deleted: PostMediaRefs[], kept: PostMediaRefs[]): PostMediaRefs {
  const keptMedia = new Set(kept.flatMap((r) => r.mediaIds));
  const keptDrive = new Set(kept.flatMap((r) => r.driveFileIds));
  const mediaIds = new Set(deleted.flatMap((r) => r.mediaIds).filter((id) => !keptMedia.has(id)));
  const driveFileIds = new Set(deleted.flatMap((r) => r.driveFileIds).filter((id) => !keptDrive.has(id)));
  return { mediaIds: Array.from(mediaIds), driveFileIds: Array.from(driveFileIds) };
}
