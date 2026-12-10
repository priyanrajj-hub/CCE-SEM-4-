"use client";

import { useState } from "react";

interface CampusPhotoProps {
  src: string;
  fallback: string;
  alt: string;
  className?: string;
}

/**
 * Renders verified online Amrita Chennai campus/lab photography and falls back cleanly
 * to bundled offline assets if the device goes offline in PWA mode.
 */
export function CampusPhoto({ src, fallback, alt, className = "" }: CampusPhotoProps) {
  const [imgSrc, setImgSrc] = useState(src);
  return (
    <img
      src={imgSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (imgSrc !== fallback) setImgSrc(fallback);
      }}
      className={className}
    />
  );
}
