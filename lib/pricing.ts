export type Quote = {
  id: string;
  provider: string;
  plan: string;
  amount: number;
  currency: "USD";
  period: "month" | "year";
  basis: string;
  source: string;
  observed: string;
  kind: "curated" | "synced";
  note?: string;
};
export type ApiModel = {
  provider: string;
  id: string;
  input: number;
  output: number;
  context: number;
  source: string;
  observed: string;
  note?: string;
  retirement?: string;
  retirementSource?: string;
};
export const curatedQuotes: Quote[] = [
  {
    id: "chatgpt-plus-month",
    provider: "ChatGPT",
    plan: "Plus",
    amount: 20,
    currency: "USD",
    period: "month",
    basis: "individual subscription",
    source: "https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus",
    observed: "2026-12-20",
    kind: "curated",
  },
  {
    id: "claude-pro-month",
    provider: "Claude",
    plan: "Pro",
    amount: 20,
    currency: "USD",
    period: "month",
    basis: "individual subscription",
    source: "https://claude.com/pricing",
    observed: "2026-12-20",
    kind: "curated",
  },
  {
    id: "claude-pro-year",
    provider: "Claude",
    plan: "Pro",
    amount: 200,
    currency: "USD",
    period: "year",
    basis: "individual subscription; billed upfront",
    source: "https://claude.com/pricing",
    observed: "2026-12-20",
    kind: "curated",
  },
  {
    id: "google-ai-pro-month",
    provider: "Gemini",
    plan: "Google AI Pro (5 TB)",
    amount: 19.99,
    currency: "USD",
    period: "month",
    basis: "individual subscription, US",
    source: "https://one.google.com/about/plans?gl=US&hl=en-US",
    observed: "2026-12-20",
    kind: "curated",
  },
];
export const pricingProviders = [
  "ChatGPT",
  "Claude",
  "Gemini",
  "Cursor",
  "GitHub Copilot",
] as const;
const snapshot = "2026-12-20";
export const apiModels: ApiModel[] = [
  {
    provider: "OpenAI",
    id: "gpt-5.4-mini",
    input: 0.75,
    output: 4.5,
    context: 400000,
    source: "https://developers.openai.com/api/docs/models/gpt-5.4-mini",
    observed: snapshot,
  },
  {
    provider: "OpenAI",
    id: "gpt-5.4",
    input: 2.5,
    output: 15,
    context: 1050000,
    source: "https://developers.openai.com/api/docs/models/gpt-5.4",
    observed: snapshot,
    note: "Prompts over 272K input tokens: 2× input and 1.5× output rates for the full session.",
  },
  {
    provider: "OpenAI",
    id: "gpt-4.1-mini",
    input: 0.4,
    output: 1.6,
    context: 1047576,
    source: "https://developers.openai.com/api/docs/models/gpt-4.1-mini",
    observed: snapshot,
    retirement: "2027-01-14",
    retirementSource: "https://developers.openai.com/api/docs/deprecations",
  },
  ...[
    ["claude-fable-5-2", 8, 40],
    ["claude-opus-5-5", 4, 20],
    ["claude-sonnet-5-5", 2, 10],
  ].map(([id, input, output]) => ({
    provider: "Anthropic",
    id: id as string,
    input: input as number,
    output: output as number,
    context: 1000000,
    source: "https://platform.claude.com/docs/en/about-claude/models/overview",
    observed: snapshot,
  })),
];
export function monthlyEquivalent(amount: number, period: "month" | "year") {
  return period === "year" ? amount / 12 : amount;
}
export function retirementDays(date: string, now: Date) {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const target = Date.parse(date + "T00:00:00Z");
  return Math.round((target - today) / 86400000);
}
