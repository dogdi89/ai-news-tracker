import test from "node:test";
import assert from "node:assert/strict";
import {
  companies,
  orderedTools,
  toolsForCompany,
  startsGroup,
} from "../lib/companies";
import { allTools } from "../lib/radar-tools";

test("every tool appears once, adjacent to its siblings", () => {
  assert.deepEqual([...orderedTools].sort(), [...allTools].sort());
  for (const company of companies) {
    const group = toolsForCompany(company);
    const first = orderedTools.indexOf(group[0]);
    assert.deepEqual(orderedTools.slice(first, first + group.length), group);
  }
  assert.deepEqual(toolsForCompany("Google"), [
    "Antigravity",
    "Gemini",
    "Gemini CLI",
  ]);
  assert.deepEqual(toolsForCompany("OpenAI"), ["ChatGPT", "Codex CLI"]);
  assert.equal(startsGroup(3), true);
  assert.equal(startsGroup(4), false);
  assert.deepEqual(toolsForCompany(""), orderedTools);
});
