"use client";
import { useMemo, useState } from "react";
import { Tv } from "lucide-react";

export type MatchChannel = {
  channel: string;
  country: string;
  logo: string | null;
};

const COLLAPSED_COUNT = 3;

/** Best-effort guess of the viewer's country name from the browser locale (e.g. "en-EG" → "Egypt"). */
function localeCountry(): string | null {
  try {
    const region = new Intl.Locale(navigator.language).region;
    return region ? (new Intl.DisplayNames(["en"], { type: "region" }).of(region) ?? null) : null;
  } catch {
    return null;
  }
}

function ChannelLogo({ channel }: { channel: MatchChannel }) {
  const [failed, setFailed] = useState(false);
  if (channel.logo && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote logos from an arbitrary set of hosts
      <img
        src={channel.logo}
        alt=""
        width={28}
        height={28}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-7 w-7 shrink-0 rounded object-contain bg-background"
      />
    );
  }
  return (
    <span
      aria-hidden
      className="h-7 w-7 shrink-0 rounded bg-background flex items-center justify-center text-[11px] font-bold text-muted-foreground"
    >
      {channel.channel.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * "Where to watch" card. Renders nothing when there are no listings — the data is crowd-sourced,
 * so an empty state would be shown for most matches. Hidden for finished matches by the caller.
 */
export function MatchBroadcast({ channels, live }: { channels: MatchChannel[] | null | undefined; live?: boolean }) {
  const countries = useMemo(
    () => Array.from(new Set((channels ?? []).map(c => c.country))).sort((a, b) => a.localeCompare(b)),
    [channels],
  );
  // Remember an explicit choice; otherwise prefer the viewer's own country, then the first one listed.
  const [picked, setPicked] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  if (!channels || channels.length === 0) return null;

  const guess = localeCountry();
  const country = picked && countries.includes(picked)
    ? picked
    : guess && countries.includes(guess) ? guess : countries[0];

  const inCountry = channels.filter(c => c.country === country);
  const visible = expanded ? inCountry : inCountry.slice(0, COLLAPSED_COUNT);
  const hidden = inCountry.length - visible.length;

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
          <Tv className="h-3.5 w-3.5" />
          Where to watch
          {live && <span className="animate-live inline-block h-1.5 w-1.5 rounded-full bg-live" aria-label="Live" />}
        </p>
        {countries.length > 1 ? (
          <select
            value={country}
            onChange={e => { setPicked(e.target.value); setExpanded(false); }}
            aria-label="Country"
            className="h-7 max-w-[55%] rounded-md border border-border bg-card-elevated px-2 text-xs text-foreground"
          >
            {countries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : (
          <span className="text-xs text-muted-foreground">{country}</span>
        )}
      </div>

      <ul className="space-y-1.5">
        {visible.map(c => (
          <li key={`${c.country}-${c.channel}`} className="flex items-center gap-2.5 rounded-md bg-card-elevated p-2.5">
            <ChannelLogo channel={c} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.channel}</span>
          </li>
        ))}
      </ul>

      {(hidden > 0 || expanded) && inCountry.length > COLLAPSED_COUNT && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="w-full text-center text-xs text-primary hover:underline"
        >
          {expanded ? "Show fewer" : `Show all ${inCountry.length} channels`}
        </button>
      )}

      <p className="text-[10px] text-muted-foreground">Broadcast info may vary.</p>
    </div>
  );
}
