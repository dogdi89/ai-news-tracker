"use client";
import { useEffect, useMemo, useState } from "react";
import type { Source } from "../types/radar";
import {
  apiModels,
  curatedQuotes,
  monthlyEquivalent,
  pricingProviders,
  retirementDays,
  type Quote,
} from "../lib/pricing";
type Choice = { quote: string; custom: string; period: "month" | "year" };
type Choices = Record<string, Choice>;
const key = "ai-radar-subscription-budget-v1";
export function PricingComparison({
  sources,
  now,
}: {
  sources: Source[];
  now: number;
}) {
  const [choices, setChoices] = useState<Choices>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved))
        setChoices(saved);
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(choices));
      } catch {}
  }, [choices, ready]);
  const source = sources.find((s) => s.id === "copilot-prices");
  const synced: Quote[] = (source?.prices || []).flatMap((p) => {
    const amount = Number(p.amount);
    return Number.isFinite(amount) && amount >= 0 && source?.lastSuccess
      ? [
          {
            id: `copilot-${p.plan}-month`,
            provider: "GitHub Copilot",
            plan: p.plan,
            amount,
            currency: "USD" as const,
            period: "month" as const,
            basis: p.basis,
            source: source.url,
            observed: source.lastSuccess,
            kind: "synced" as const,
            note: source.error
              ? "Last retained observation; latest check failed."
              : undefined,
          },
        ]
      : [];
  });
  const quotes = [...curatedQuotes, ...synced];
  const lines = pricingProviders.map((provider) => {
    const c = choices[provider];
    const quote = quotes.find((q) => q.id === c?.quote);
    const custom =
      c?.quote === "custom" && /^\d+(?:\.\d{1,2})?$/.test(c.custom || "")
        ? Number(c.custom)
        : NaN;
    const value = quote
      ? monthlyEquivalent(quote.amount, quote.period)
      : Number.isFinite(custom)
        ? monthlyEquivalent(custom, c.period)
        : null;
    return { provider, c, quote, value };
  });
  const total = lines.reduce((sum, x) => sum + (x.value ?? 0), 0);
  const count = lines.filter((x) => x.value !== null).length;
  const history = useMemo(
    () =>
      [...(source?.priceHistory || [])].sort((a, b) =>
        a.observedAt.localeCompare(b.observedAt),
      ),
    [source?.priceHistory],
  );
  function update(provider: string, patch: Partial<Choice>) {
    setChoices((old) => ({
      ...old,
      [provider]: {
        ...(old[provider] ?? { quote: "", custom: "", period: "month" }),
        ...patch,
      },
    }));
  }
  return (
    <details className="pricing-panel">
      <summary>
        Pricing comparison <span>Plans &amp; API models</span>
      </summary>
      <div className="pricing-content">
        <p>
          US individual USD observations, excluding taxes and usage overages.
          Curated snapshots are dated; synced prices show their last successful
          observation. Verify current terms at the linked source.
        </p>
        <div className="price-grid">
          {lines.map(({ provider, c, value }) => (
            <section className="price-card" key={provider}>
              <h3>{provider}</h3>
              {quotes
                .filter((q) => q.provider === provider)
                .map((q) => (
                  <p key={q.id}>
                    <a href={q.source} target="_blank" rel="noreferrer">
                      {q.plan} · ${q.amount.toFixed(2)} / {q.period}
                    </a>
                    <br />
                    <small>
                      {q.basis} · {q.kind} {q.observed.slice(0, 10)}
                      {q.note ? ` · ${q.note}` : ""}
                    </small>
                  </p>
                ))}
              {provider === "Cursor" && (
                <p>
                  Standalone subscription price unavailable.{" "}
                  <a
                    href="https://cursor.com/pricing"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Official pricing page
                  </a>
                </p>
              )}
              {provider === "GitHub Copilot" && !synced.length && (
                <p>
                  Awaiting a successful structured price observation.{" "}
                  <a
                    href="https://github.com/features/copilot/plans"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Official plans
                  </a>
                </p>
              )}
              <label>
                Include in estimate{" "}
                <select
                  aria-label={`${provider} subscription`}
                  value={c?.quote || ""}
                  onChange={(e) => update(provider, { quote: e.target.value })}
                >
                  <option value="">None</option>
                  {quotes
                    .filter((q) => q.provider === provider)
                    .map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.plan} · ${q.amount.toFixed(2)} / {q.period}
                      </option>
                    ))}
                  <option value="custom">Custom USD amount</option>
                </select>
              </label>
              {c?.quote === "custom" && (
                <div className="custom-price">
                  <label>
                    Custom USD{" "}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={c.custom}
                      onChange={(e) =>
                        update(provider, { custom: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Billing{" "}
                    <select
                      value={c.period}
                      onChange={(e) =>
                        update(provider, {
                          period: e.target.value as "month" | "year",
                        })
                      }
                    >
                      <option value="month">Monthly</option>
                      <option value="year">Annual upfront</option>
                    </select>
                  </label>
                </div>
              )}
              {value !== null && (
                <small>Estimated monthly equivalent: ${value.toFixed(2)}</small>
              )}
            </section>
          ))}
        </div>
        <div className="budget-total">
          <strong>Estimated monthly equivalent: ${total.toFixed(2)}</strong>
          <span>
            {count} subscription{count === 1 ? "" : "s"} included · annual
            charges divided by 12; actual payment timing differs. Custom amounts
            are yours, not provider observations.
          </span>
        </div>
        <details className="price-history">
          <summary>Observed Copilot price history</summary>
          {history.length ? (
            <ul>
              {history.map((entry, index) => {
                const previous = history
                  .slice(0, index)
                  .filter(
                    (x) =>
                      x.plan === entry.plan &&
                      x.currency === entry.currency &&
                      x.basis === entry.basis,
                  )
                  .at(-1);
                const delta = previous
                  ? Number(entry.amount) - Number(previous.amount)
                  : null;
                return (
                  <li key={`${entry.plan}-${entry.observedAt}-${index}`}>
                    {entry.plan}: USD {entry.amount} {entry.basis} ·{" "}
                    {new Date(entry.observedAt).toLocaleString("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {delta !== null &&
                      ` · ${delta >= 0 ? "+" : "−"}$${Math.abs(delta).toFixed(2)} from previous observation`}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>
              No recorded history yet. History begins when structured price
              checks run; older changes are not reconstructed.
            </p>
          )}
        </details>
        <details className="model-prices">
          <summary>Model API prices &amp; context</summary>
          <p>
            Curated {apiModels[0].observed} · standard uncached text, USD per 1
            million input/output tokens. Context is the published total window;
            output limits and other modes may differ.
          </p>
          <div className="model-scroll">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Input</th>
                  <th>Output</th>
                  <th>Context tokens</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {apiModels.map((m) => {
                  const days = m.retirement
                    ? retirementDays(m.retirement, new Date(now))
                    : null;
                  return (
                    <tr key={m.id}>
                      <td>
                        <a href={m.source} target="_blank" rel="noreferrer">
                          {m.id}
                        </a>
                        <small>{m.provider}</small>
                      </td>
                      <td>${m.input.toFixed(2)}</td>
                      <td>${m.output.toFixed(2)}</td>
                      <td>{m.context.toLocaleString("en-US")}</td>
                      <td>
                        {m.note || "—"}
                        {m.retirement && (
                          <>
                            <br />
                            <a
                              href={m.retirementSource}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Shutdown {m.retirement}
                            </a>{" "}
                            ·{" "}
                            {days! < 0
                              ? "date passed"
                              : days === 0
                                ? "today (UTC date)"
                                : `${days} calendar days (UTC)`}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </details>
  );
}
