import type { ReactNode } from "react";
import { motion, type Transition } from "motion/react";

/** One spring for the whole app, tuned to feel like iOS: quick, settled, no wobble. */
export const SPRING: Transition = { type: "spring", stiffness: 420, damping: 38, mass: 0.9 };
export const SOFT_SPRING: Transition = { type: "spring", stiffness: 220, damping: 30, mass: 1 };

/** Rises into place the first time it scrolls into view. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return <motion.div className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ ...SOFT_SPRING, delay }}>{children}</motion.div>;
}

/** The highlight that glides between the options of one group. Put it inside a `relative isolate` button. */
export function Pill({ group, className = "bg-secondary" }: { group: string; className?: string }) {
  return <motion.span layoutId={`pill-${group}`} aria-hidden="true" className={`absolute inset-0 -z-10 rounded-md ${className}`} transition={SPRING} />;
}
