import { Link } from "@tanstack/react-router";
import compass from "@/assets/nirmaan-compass-logo.png.asset.json";

/** Use the exact uploaded silhouette in the surrounding text colour. */
export function NirmaanSymbol({ className = "h-7 w-6 sm:h-9 sm:w-8" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 bg-current ${className}`} style={{ maskImage: `url("${compass.url}")`, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />;
}

export function Logo(_props: { animated?: boolean }) {
  return (
    <Link to="/" className="inline-flex shrink-0 items-center gap-1.5 text-foreground sm:gap-2.5" aria-label="NIRMAAN home">
      <NirmaanSymbol className="h-5 w-3 min-[360px]:h-7 min-[360px]:w-6 min-[390px]:h-8 min-[390px]:w-7 sm:h-10 sm:w-9" />
      <span className="nirmaan-wordmark text-[13px] font-bold min-[360px]:text-base min-[390px]:text-[17px] sm:text-[26px]">NIRMAAN</span>
    </Link>
  );
}
