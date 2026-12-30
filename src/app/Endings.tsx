import { lazy, Suspense } from "react";
import type { useEndings } from "./useEndings";

// Three.js is large, and only needed once somebody wins.
const MomentScreen = lazy(() => import("../callout/MomentScreen").then((module) => ({ default: module.MomentScreen })));
/** Fetch it ahead, once there is a win to show. */
export const loadCallout = () => import("../callout/Callout");
const Callout = lazy(() => loadCallout().then((module) => ({ default: module.Callout })));

export const Endings = ({ won, moment, voice, close }: Pick<ReturnType<typeof useEndings>, "won" | "moment" | "voice" | "close">) => (
  <Suspense>
    {moment && <MomentScreen moment={moment} voice={voice} onClose={close} />}
    {won && <Callout {...won} voice={voice} onClose={close} />}
  </Suspense>
);
