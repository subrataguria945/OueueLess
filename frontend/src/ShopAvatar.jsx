import { useState } from "react";
import { getCategoryIcon, resolveShopImage } from "./shopUtils";

/**
 * Renders a shop's real database image if available, falling back directly
 * to a shop/category icon or custom fallback node when no image exists or fails to load.
 */
export function ShopImage({
  shop,
  className = "",
  style,
  fallback,
}) {
  const realImage = resolveShopImage(shop);
  const [failedSrc, setFailedSrc] = useState(null);

  const showReal = Boolean(realImage && failedSrc !== realImage);
  if (!showReal) {
    const content =
      fallback ??
      (shop?.icon || getCategoryIcon(shop?.categoryLabel || shop?.category) || "🏪");
    return typeof content === "string" || typeof content === "number" ? (
      <span aria-hidden="true">{content}</span>
    ) : (
      content
    );
  }

  return (
    <img
      src={realImage}
      alt={shop?.name || shop?.shop_name || "Shop"}
      className={className}
      style={style}
      onError={() => setFailedSrc(realImage)}
    />
  );
}

/**
 * Renders a shop avatar container with real image or category/shop icon fallback.
 */
export function ShopAvatar({ shop, className }) {
  const iconFallback =
    shop?.icon || getCategoryIcon(shop?.categoryLabel || shop?.category) || "🏪";
  return (
    <div className={className}>
      <ShopImage shop={shop} fallback={iconFallback} />
    </div>
  );
}
