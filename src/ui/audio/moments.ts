// Which sounds a sim moment earns (spec 11 section 5.23). Pure, so it's tested without a browser.
import type { SimWeek } from "../../worker/views/simProgress";
import type { SoundEvent } from "./stadium";

/** A simmed week: your result (win, loss, or the plain week horn for a tie or a bye), then a whistle if one
 * of your players was hurt badly enough to make the week's headlines. */
export function weekSounds(week: SimWeek): SoundEvent[] {
  const out: SoundEvent[] = [week.user?.result === "W" ? "win" : week.user?.result === "L" ? "loss" : "weekDone"];
  if (week.headlines.some((h) => h.key.startsWith("inj-") && h.tone === "bad")) out.push("injury");
  return out;
}

/** Live game flashes that get the crowd going. */
export function flashSound(label: string | undefined): SoundEvent | null {
  if (!label) return null;
  return /TOUCHDOWN|INTERCEPTION|FUMBLE|SAFETY|PICK/i.test(label) ? "bigPlay" : null;
}
