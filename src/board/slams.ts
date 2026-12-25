/** How a set is called: brought together above the table, held there for a moment, then slammed into the corner. In seconds. */
export interface Slam { readonly gather: number; readonly hang: number; readonly dash: number; readonly force: number }
export const SLAMS = {
  chi: { gather: 0.2, hang: 0.05, dash: 0.17, force: 0.7 },
  pon: { gather: 0.2, hang: 0.12, dash: 0.13, force: 0.95 },
  openKan: { gather: 0.22, hang: 0.2, dash: 0.12, force: 1 },
  closedKan: { gather: 0.26, hang: 0.24, dash: 0.12, force: 1 },
} as const satisfies Record<string, Slam>;
export const slamTime = ({ gather, hang, dash }: Slam) => gather + hang + dash;
