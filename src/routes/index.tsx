import { ThemeToggle } from "@/components/nirmaan/ThemeToggle";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/nirmaan/Logo";
import { useAuth } from "@/hooks/useAuth";
import courtyard from "@/assets/nirmaan-courtyard.jpg";
import courtyardMobile from "@/assets/nirmaan-courtyard-mobile.jpg";
import { StudioFooter } from "@/components/nirmaan/StudioFooter";
import { Reveal } from "@/components/nirmaan/Motion";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NIRMAAN — Architectural Precision in 3D" },
      {
        name: "description",
        content:
          "Draft 2D floor plans, see them instantly in 3D and run automated compliance and Vastu audits — all in your browser.",
      },
      { property: "og:title", content: "NIRMAAN — Architectural Precision in 3D" },
      {
        property: "og:description",
        content: "Blueprint drafting, real-time 3D visualisation and compliance audits in one studio.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user } = useAuth();
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const observer = new IntersectionObserver(([entry]) => {
      image.dataset["visible"] = String(!!entry?.isIntersecting && !document.hidden);
    });
    const visibility = () => { image.dataset["visible"] = String(!document.hidden && image.getBoundingClientRect().bottom > 0); };
    observer.observe(image);
    document.addEventListener("visibilitychange", visibility);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  return <div id="page-top" className="front-page bg-background">
    <header className="studio-header grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-5 py-4 sm:flex sm:justify-between sm:px-10">
      <div className="min-w-0"><Logo /></div>
      <nav aria-label="Main navigation" className="col-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:shrink-0">
        <ThemeToggle className="col-start-2 row-start-1 justify-self-end" />
        {user ? <Button asChild className="col-start-1 row-start-1 justify-self-start"><Link to="/dashboard">Your projects <ArrowUpRight /></Link></Button> : <>
          <Button variant="ghost" asChild className="col-start-1 row-start-1 justify-self-start"><Link to="/login">Sign in</Link></Button>
          <Button asChild className="col-span-2 row-start-2 sm:w-auto"><Link to="/register">Open studio <ArrowUpRight /></Link></Button>
        </>}
      </nav>
    </header>
    <main>
      <section className="courtyard-hero relative overflow-hidden">
        <picture><source media="(max-width: 767px)" srcSet={courtyardMobile} /><img ref={imageRef} src={courtyard} alt="A contemporary courtyard residence with sculptural concrete planes and floor-to-ceiling glass" width={1920} height={1088} fetchPriority="high" className="hero-image absolute inset-0 h-full w-full object-cover" /></picture>
        <div className="hero-scrim absolute inset-0" />
        <div className="studio-enter absolute inset-x-0 bottom-0 px-6 pb-9 text-hero-ink sm:px-10 sm:pb-12">
          <span className="font-mono text-xs">THE ARCHITECTURAL STUDIO</span>
          <h1 className="mt-4 font-display text-7xl leading-none sm:text-9xl">NIRMAAN</h1>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-6"><p className="max-w-md text-lg leading-relaxed">From the first line to a space you can explore.</p><Button variant="outline" size="lg" asChild className="h-12 border-hero-ink/50 bg-transparent text-hero-ink hover:bg-hero-ink hover:text-hero-ink-contrast"><Link to={user ? "/dashboard" : "/register"}>Enter the studio <ArrowUpRight /></Link></Button></div>
        </div>
      </section>
      <section id="studio-introduction" className="mx-auto max-w-7xl px-6 py-10 sm:px-10 sm:py-14">
        <Reveal className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6"><h2 className="font-display text-4xl sm:text-5xl">A considered approach to space.</h2><span className="font-mono text-xs text-muted-foreground">DRAW / EXPLORE / REFINE</span></Reveal>
        <div className="grid sm:grid-cols-3">{[["01", "The plan", "Precise walls, openings and furniture."],["02", "The perspective", "A live three-dimensional view of your design."],["03", "The review", "An indicative check of access, light and layout."]].map(([n,title,description], i) => <Reveal key={n} delay={i * 0.09}><article className="border-b border-border py-7 sm:pr-8"><span className="font-mono text-xs text-primary">{n}</span><h3 className="mt-4 text-xl">{title}</h3><p className="mt-2 text-sm text-muted-foreground">{description}</p></article></Reveal>)}</div>
      </section>
    </main>
    <StudioFooter />
  </div>;
}
