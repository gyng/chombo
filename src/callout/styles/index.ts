import type { MakeStyle } from "../stage";
import type { PlayedStyle } from "../show";
import { bowling } from "./bowling";
import { fever } from "./fever";
import { inferno } from "./inferno";
import { neon } from "./neon";
import { showdown } from "./showdown";

export const MAKERS: Record<PlayedStyle, MakeStyle> = { neon, inferno, showdown, bowling, fever };
