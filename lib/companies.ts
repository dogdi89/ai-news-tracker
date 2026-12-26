import type { ToolName } from "@/types/radar";
import { allTools } from "./radar-tools";
import { toolRegistry } from "./tool-registry";

export const companyByTool = Object.fromEntries(
  allTools.map((tool) => [tool, toolRegistry[tool].company]),
) as Record<ToolName, string>;

export const companies = [...new Set(Object.values(companyByTool))].sort();
const families = companies.filter(
  (c) => allTools.filter((t) => companyByTool[t] === c).length > 1,
);
function rank(tool: ToolName) {
  const i = families.indexOf(companyByTool[tool]);
  return i < 0 ? families.length : i;
}
export const orderedTools = [...allTools].sort(
  (a, b) => rank(a) - rank(b) || a.localeCompare(b, "en"),
);
export function toolsForCompany(company: string) {
  return company
    ? orderedTools.filter((t) => companyByTool[t] === company)
    : orderedTools;
}
export function startsGroup(index: number) {
  return (
    index > 0 && rank(orderedTools[index]) !== rank(orderedTools[index - 1])
  );
}
