import { Link } from "@tanstack/react-router";
import compass from "@/assets/nirmaan-compass-logo.png.asset.json";

/** Use the exact uploaded silhouette in the surrounding text colour. */
export function NirmaanSymbol({ className = "h-7 w-6 sm:h-9 sm:w-8" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 bg-current ${className}`} style={{ maskImage: `url("${compass.url}")`, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />;
}

export function Logo(_props: { animated?: boolean }) {
  return (
    <Link to="/" className="inline-flex shrink-0 items-center gap-1.5 text-foreground sm:gap-2.5" aria-label="NIRMAAN home">
      <NirmaanSymbol className="h-5 w-4 min-[360px]:h-7 min-[360px]:w-6 sm:h-9 sm:w-8" />
      <span className="text-[13px] font-semibold tracking-wide min-[360px]:text-base sm:text-2xl">NIRMAAN</span>
    </Link>
  );
}
