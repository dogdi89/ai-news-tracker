"use client";
import type { SummaryReport } from "../types/radar";
export function SummaryInfo({ report }: { report: SummaryReport | null }) {
  let label = "No sync mode reported yet.";
  if (report?.requested === "extractive")
    label = "Extractive summaries · no model required";
  if (report?.requested === "gemini")
    label = "Gemini API configured for the last sync";
  if (report?.requested === "mock")
    label = "Mock summaries in the last preview";
  if (report?.requested === "ollama")
    label =
      report.fallbacks > 0
        ? `Ollama: ${report.accepted} accepted · ${report.fallbacks} extractive fallback${report.fallbacks === 1 ? "" : "s"}`
        : report.accepted > 0
          ? `Ollama: ${report.accepted} accepted · extractive safeguards active`
          : "Ollama configured · no local summaries used in the last sync";
  return (
    <details className="summary-info">
      <summary>
        Summary mode <span>{label}</span>
      </summary>
      <div>
        <p>
          Readers need no model or API key. The local sync uses extractive
          summaries by default.
        </p>
        <p>
          Optional: configure a local model and run{" "}
          <code>npm run sync -- --ollama</code>. Only exact source excerpts are
          accepted; unavailable or invalid output uses extractive fallback.
          Price comparisons remain deterministic.
        </p>
        <p>
          Optional Gemini API summaries require server-side configuration and
          explicit paid-request approval:{" "}
          <code>npm run sync -- --gemini --allow-paid-gemini</code>. API
          credentials remain on the sync host.
        </p>
        {report && (
          <p>
            Last reported sync:{" "}
            {new Date(report.checkedAt).toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            .{" "}
            {report.requested === "ollama" &&
              `${report.deterministic} items used deterministic processing without a local summary.`}
          </p>
        )}
        <p>See README for setup and limitations.</p>
      </div>
    </details>
  );
}
