import { isStickerId, stickerAnimSrc, stickerStaticSrc } from "../domain/stickers";

type StickerBadgeProps = {
  id: string;
  animated?: boolean;
  className?: string;
};

export function StickerBadge({ id, animated = false, className }: StickerBadgeProps) {
  if (!isStickerId(id)) return null;
  return (
    <img
      className={className ? `sticker-art ${className}` : "sticker-art"}
      src={animated ? stickerAnimSrc(id) : stickerStaticSrc(id)}
      alt=""
      draggable={false}
      decoding="async"
    />
  );
}
