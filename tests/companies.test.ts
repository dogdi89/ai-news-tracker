import test from "node:test";
import assert from "node:assert/strict";
import {
  companies,
  orderedTools,
  toolsForCompany,
  startsGroup,
} from "../lib/companies";
import { allTools } from "../lib/radar-tools";
import { matchToolsFromConfig, toolRegistry } from "../lib/tool-registry";

test("every tool appears once, adjacent to its siblings", () => {
  assert.deepEqual([...orderedTools].sort(), [...allTools].sort());
  for (const tool of allTools) {
    assert.ok(toolRegistry[tool].icon.length > 0);
    assert.ok(toolRegistry[tool].aliases.length > 0);
  }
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

test("matchToolsFromConfig matches exact package and MCP keys without inspecting values", () => {
  const matched = matchToolsFromConfig(
    JSON.stringify({
      mcpServers: {
        Codex: { env: { SECRET: "cursor" } },
        "claude-code": {},
      },
      devDependencies: {
        "@zed-industries/zed": "1.0.0",
      },
    }),
  );
  assert.deepEqual(matched, ["Claude Code", "Codex CLI", "Zed"]);
});
