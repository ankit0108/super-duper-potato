// Which platforms are switched on (Settings → Platforms). X was switched off on 1 Dec 2026: its working screens
// hide it, while History and Insights keep the posts already made there.
import type { DeskState, Platform } from "@/types";

type WithSettings = Pick<DeskState, "settings"> | null | undefined;

function platformSettings(view: WithSettings, p: Platform): Record<string, unknown> | undefined {
  const all = (view?.settings as { platforms?: Record<string, Record<string, unknown>> } | undefined)?.platforms;
  return all?.[p];
}

/** On unless the settings say otherwise (an older desk.json has no flag: X was on then). */
export function platformOn(view: WithSettings, p: Platform): boolean {
  return platformSettings(view, p)?.enabled !== false;
}

export function xOn(view: WithSettings): boolean {
  return platformOn(view, "x");
}

/** The platforms the desk offers for new work, LinkedIn first. */
export function onPlatforms(view: WithSettings): Platform[] {
  const on = (["linkedin", "x"] as const).filter((p) => platformOn(view, p));
  return on.length ? [...on] : ["linkedin"];
}
