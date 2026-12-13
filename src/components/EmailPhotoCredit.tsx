import type { EmailPhoto } from "@/lib/marketing";
import { photoCreditText } from "@/lib/local-letter-photos";

export function EmailPhotoCredit({ photo }: { photo: EmailPhoto }) {
  if (!photo.sourceUrl || !photo.credit) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      <a href={photo.sourceUrl} target="_blank" rel="noreferrer" className="underline">{photoCreditText({ credit: photo.credit, license: photo.license ?? "Reuse rights unverified", rightsVerified: photo.rightsVerified === true })}</a>
      {photo.licenseUrl && photo.rightsVerified && <> · <a href={photo.licenseUrl} target="_blank" rel="noreferrer" className="underline">License details</a></>}
    </p>
  );
}
