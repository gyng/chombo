import type { MakeStyle } from "../stage";
import type { PlayedStyle } from "../show";
import { bowling } from "./bowling";
import { fever } from "./fever";
import { inferno } from "./inferno";
import { neon } from "./neon";
import { showdown } from "./showdown";

/** The dragon has a stage of its own, in dragon.ts. */
export const MAKERS: Record<Exclude<PlayedStyle, "dragon">, MakeStyle> = { neon, inferno, showdown, bowling, fever };
