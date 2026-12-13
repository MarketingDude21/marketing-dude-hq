import { useState } from "react";
import type { EmailPhoto } from "@/lib/marketing";
import { EmailPhotoCredit } from "@/components/EmailPhotoCredit";

// A photo shown inside the email preview, under the paragraph it belongs to.
export function EmailInlinePhoto({ photo }: { photo: EmailPhoto }) {
  // A photo whose file no longer opens is not drawn in the preview.
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <figure className="my-3 overflow-hidden rounded-xl border border-border bg-muted/40 p-2">
      <img
        src={photo.url}
        alt={photo.credit ?? "Email photo"}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="max-h-72 w-full rounded-lg object-contain"
      />
      <figcaption className="whitespace-normal">
        <EmailPhotoCredit photo={photo} />
      </figcaption>
    </figure>
  );
}
