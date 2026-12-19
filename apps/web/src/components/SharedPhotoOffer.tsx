import { formatBytes } from "../lib/units";
import { Button } from "./ui/button";

/**
 * A file shared to the app waits here. Any site can post to the share target, so the file isn't
 * read, previewed or compressed until the visitor taps "Use this photo".
 */
export function SharedPhotoOffer({
  file,
  onUse,
  onDecline,
}: {
  file: File;
  onUse: () => void;
  onDecline: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Shared photo"
      className="grid gap-3 border-b border-line bg-paper p-4"
    >
      <p className="text-[15px] text-ink">
        A photo was shared to Tools:{" "}
        <span className="num font-semibold break-all">{file.name}</span> (
        {formatBytes(file.size)}). Use it only if you chose it.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={onUse}>
          Use this photo
        </Button>
        <Button size="sm" variant="outline" onClick={onDecline}>
          Not this one
        </Button>
      </div>
    </div>
  );
}
