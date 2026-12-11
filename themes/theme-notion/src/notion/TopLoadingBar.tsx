import { cn } from "../lib/utils.js";
import { Progress } from "../ui/progress.js";
import { StreamedScript } from "../lib/StreamedScript.js";

export interface TopLoadingBarProps {
  /** The progress bar's accessible name (`pwaMessages.en.launch.label` in `@softure-ai/pwa`). */
  readonly label: string;
  /** 0–100 when the app knows the progress; left out, the bar slides indeterminately. */
  readonly value?: number;
  /**
   * The counter's inline script (`buildLaunchProgressScript({ rootSlot: "top-loading-bar" })` from `@softure-ai/pwa`).
   * Where the browser runs it (a streamed first load) its first value makes the bar determinate; where it does not
   * (a client-side navigation) the bar keeps sliding.
   */
  readonly script?: string;
  /**
   * The request's Content-Security-Policy nonce (`getCspNonce(await headers())` from `@softure-ai/security/csp`), for an
   * app that enforces a nonce policy: without it the policy blocks the inline counter.
   */
  readonly nonce?: string;
  readonly className?: string;
}

// A thin bar along the top edge while a route loads on a wide screen: 2 px, square, on a transparent track, above the
// page and never in the way of a pointer, so the page under it stays usable. `LaunchScreen` is its full-screen
// counterpart for a phone or an installed app; `RouteLoading` picks one of the two in the browser.
export function TopLoadingBar({ label, value, script, nonce, className }: TopLoadingBarProps) {
  return (
    <div data-slot="top-loading-bar" className={cn("pointer-events-none fixed inset-x-0 top-0 z-50", className)}>
      <Progress value={value} aria-label={label} className="h-0.5 rounded-none bg-transparent" />
      {script === undefined ? null : <StreamedScript script={script} nonce={nonce} />}
    </div>
  );
}
