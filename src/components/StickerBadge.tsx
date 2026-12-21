import { isStickerId, stickerAnimSrc, stickerStaticSrc } from "../domain/stickers";

type StickerBadgeProps = {
  id: string;
  animated?: boolean;
  className?: string;
  /** Change this to remount the animated WebP and replay it from the start. */
  playKey?: number | string;
};

export function StickerBadge({ id, animated = false, className, playKey }: StickerBadgeProps) {
  if (!isStickerId(id)) return null;
  return (
    <img
      key={animated ? `${id}-${playKey ?? 0}` : id}
      className={className ? `sticker-art ${className}` : "sticker-art"}
      src={animated ? stickerAnimSrc(id) : stickerStaticSrc(id)}
      alt=""
      draggable={false}
      decoding="async"
    />
  );
}
