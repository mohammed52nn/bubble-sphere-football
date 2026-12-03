import { useState } from "react";

/** Club logo from Wikimedia Commons when there is one; renders nothing if it fails to load. */
export function ClubLogo({ src, alt, className = "h-6 w-6" }: { src: string | null | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 object-contain`}
    />
  );
}
