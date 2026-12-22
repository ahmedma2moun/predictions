"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHANNEL_COUNTRY_NAMES, countryFlag, isChannelCountry, type GroupedChannels } from "@/lib/match-channel-countries";

/** "Where to watch" card. Renders nothing when no channels are known — that is not the same as "not televised". */
export function WhereToWatch({ channels }: { channels: GroupedChannels[] | null | undefined }) {
  if (!channels || channels.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Where to watch</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {channels.map(group => (
          <div key={group.countryCode} className="flex items-start gap-3 text-sm">
            <span className="shrink-0 w-32 flex items-center gap-1.5 font-medium">
              <span aria-hidden="true">{countryFlag(group.countryCode)}</span>
              <span className="truncate">
                {isChannelCountry(group.countryCode) ? CHANNEL_COUNTRY_NAMES[group.countryCode] : group.countryCode}
              </span>
            </span>
            <span className="flex-1 min-w-0 text-muted-foreground">{group.names.join(" · ")}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
