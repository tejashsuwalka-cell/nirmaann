import { Link } from "@tanstack/react-router";
import compass from "@/assets/nirmaan-compass-logo.png.asset.json";

/** Use the exact uploaded silhouette in the surrounding text colour. */
export function NirmaanSymbol({ className = "h-7 w-6 sm:h-9 sm:w-8" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 bg-current ${className}`} style={{ maskImage: `url("${compass.url}")`, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />;
}

export function Logo(_props: { animated?: boolean }) {
  return (
    <Link to="/" className="flex w-fit shrink-0 items-center gap-0.5 text-foreground min-[360px]:gap-1 min-[390px]:gap-2 sm:gap-3" aria-label="NIRMAAN home">
      <NirmaanSymbol className="h-7 w-[18px] min-[360px]:h-8 min-[360px]:w-[26px] min-[390px]:h-10 min-[390px]:w-[34px] sm:h-12 sm:w-10" />
      <span className="nirmaan-wordmark translate-y-[2px] text-[13px] leading-none font-bold min-[360px]:text-base min-[390px]:text-[17px] sm:text-[26px]">NIRMAAN</span>
    </Link>
  );
}
