/** Mirror the door leaf and hinge consistently in plan, sheet and 3D. */
export const doorMirror = (swing?: "left" | "right") => swing === "right" ? -1 : 1;