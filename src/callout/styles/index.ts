import type { MakeStyle } from "../stage";
import type { PlayedStyle } from "../show";
import { bowling } from "./bowling";
import { cows } from "./cows";
import { desktop } from "./desktop";
import { duck } from "./duck";
import { fever } from "./fever";
import { inferno } from "./inferno";
import { neon } from "./neon";
import { roses } from "./roses";
import { rocket } from "./rocket";
import { heist } from "./heist";
import { kaiju } from "./kaiju";
import { soap } from "./soap";
import { slides } from "./slides";
import { wolf } from "./wolf";
import { showdown } from "./showdown";

/** The dragon has a stage of its own, in dragon.ts. */
export const MAKERS: Record<Exclude<PlayedStyle, "dragon">, MakeStyle> = { neon, inferno, showdown, bowling, fever, desktop, rocket, duck, cows, slides, wolf, roses, heist, kaiju, soap };
