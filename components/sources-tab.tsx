"use client";

import { ArrowUpRight, CircleHelp } from "lucide-react";
import { Brand } from "@/components/brand-icon";
import { PricingComparison } from "@/components/pricing-comparison";
import { SummaryInfo } from "@/components/summary-info";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { orderedTools } from "@/lib/companies";
import type { Source, SummaryReport } from "@/types/radar";

export function SourcesTab({
  sample,
  summaryReport,
  sources,
  now,
}: {
  sample: boolean;
  summaryReport: SummaryReport | null;
  sources: Source[];
  now: number;
}) {
  return (
    <>
      <div className="intro">
        <div>
          <div className="eyebrow">TRANSPARENT SOURCES</div>
          <h1>Sources</h1>
          <p>Release notes, plan pages and independent reset trackers.</p>
        </div>
      </div>
      <div className="notice">
        <CircleHelp size={17} aria-hidden="true" />
        <span>
          {sample
            ? "This page uses sample data. Live sync has not run yet."
            : "Sources are checked at these intervals when sync runs. Previous data is retained on failure."}
        </span>
      </div>
      <SummaryInfo report={summaryReport} />
      <PricingComparison sources={sources} now={now} />
      <div className="table-wrap">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>TOOL</TableHead>
              <TableHead>SOURCE</TableHead>
              <TableHead>CHECK INTERVAL</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...sources]
              .sort(
                (a, b) =>
                  orderedTools.indexOf(a.tool) - orderedTools.indexOf(b.tool),
              )
              .map((s) => (
                <TableRow key={s.id || s.url}>
                  <TableCell>
                    <div className="table-tool">
                      <Brand name={s.tool} small />
                      <strong>{s.tool}</strong>
                    </div>
                  </TableCell>
                  <TableCell>
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.url.replace("https://", "")}{" "}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                    {s.kind && <small>{s.kind}</small>}
                    {s.priceCoverage && <small>{s.priceCoverage}</small>}
                    {s.prices?.map((price) => (
                      <small key={price.plan}>
                        {price.plan}: {price.currency} {price.amount}{" "}
                        {price.basis}
                      </small>
                    ))}
                    {s.note && <small>{s.note}</small>}
                    {s.error && <small>{s.error}</small>}
                    {s.prices?.length ? (
                      <small>
                        Last successful observation:{" "}
                        {s.lastSuccess
                          ? new Date(s.lastSuccess).toLocaleString("en-US", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })
                          : "Unknown"}
                      </small>
                    ) : s.id === "copilot-prices" ? (
                      <small>Awaiting first successful observation.</small>
                    ) : null}
                    {s.lastChecked && (
                      <small>
                        Last checked:{" "}
                        {new Date(s.lastChecked).toLocaleString("en-US", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </small>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="frequency">{s.frequency}</span>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
