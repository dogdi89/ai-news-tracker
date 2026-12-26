"use client";

import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { toolRegistry } from "@/lib/tool-registry";
import type { Signal, ToolName } from "@/types/radar";

export const allSignals = [
  "All",
  "Quota & Reset",
  "New Feature",
  "Critical",
  "General",
] as const;

export function Brand({ name, small = false }: { name: ToolName; small?: boolean }) {
  const meta = toolRegistry[name];
  return (
    <span
      className={`brand brand-${meta.icon} ${small ? "small" : ""}`}
      data-invert={meta.invertIcon ? "true" : undefined}
    >
      <Image src={`/brands/${meta.icon}.svg`} width={20} height={20} alt="" />
    </span>
  );
}

export function SignalBadge({ signal }: { signal: Signal }) {
  return (
    <Badge
      variant="outline"
      className={`signal signal-${allSignals.indexOf(signal)}`}
    >
      <i aria-hidden="true" />
      {signal}
    </Badge>
  );
}
