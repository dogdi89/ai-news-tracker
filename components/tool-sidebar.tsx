"use client";

import { Building2, Check, ChevronDown, Pin } from "lucide-react";
import { Brand } from "@/components/brand-icon";
import { companies, companyByTool, startsGroup } from "@/lib/companies";
import type { ToolName } from "@/types/radar";

export function ToolSidebar({
  expandedTools,
  onToggleExpanded,
  company,
  onChooseCompany,
  choices,
  selected,
  onToggleTool,
  onSelectAllOrClear,
  onSelectOnly,
  pinned,
  onTogglePin,
}: {
  expandedTools: boolean;
  onToggleExpanded: () => void;
  company: string;
  onChooseCompany: (company: string) => void;
  choices: ToolName[];
  selected: ToolName[];
  onToggleTool: (tool: ToolName) => void;
  onSelectAllOrClear: () => void;
  onSelectOnly: (tool: ToolName) => void;
  pinned: ToolName[];
  onTogglePin: (tool: ToolName) => void;
}) {
  return (
    <section className="stack" data-expanded={expandedTools}>
      <button
        type="button"
        className="tools-disclosure"
        aria-controls="tool-choices"
        aria-expanded={expandedTools}
        onClick={onToggleExpanded}
      >
        Tools ({selected.length}) <ChevronDown size={14} aria-hidden="true" />
      </button>
      <label className="company-picker">
        <Building2 size={16} aria-hidden="true" />
        <select
          aria-label="Filter by company"
          value={company}
          onChange={(e) => onChooseCompany(e.target.value)}
        >
          <option value="">All companies</option>
          {companies.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>
      <div className="section-heading">
        <div>
          <strong>Tools</strong>
        </div>
        <button type="button" onClick={onSelectAllOrClear}>
          {selected.length === choices.length ? "Clear all" : "Select all"}
        </button>
      </div>
      <div className="tool-list" id="tool-choices">
        {[...choices]
          .sort(
            (a, b) => Number(pinned.includes(b)) - Number(pinned.includes(a)),
          )
          .map((t, index) => (
            <div
              key={t}
              className="tool-row"
              data-divider={!company && pinned.length === 0 && startsGroup(index)}
            >
              <button
                type="button"
                onClick={() => onToggleTool(t)}
                aria-pressed={selected.includes(t)}
                title={companyByTool[t]}
                className={`tool-chip ${selected.includes(t) ? "selected" : ""}`}
              >
                <Brand name={t} small />
                <span>{t}</span>
                {selected.includes(t) && <Check size={13} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="pin-tool"
                aria-label={`${pinned.includes(t) ? "Unpin" : "Pin"} ${t}`}
                aria-pressed={pinned.includes(t)}
                onClick={() => onTogglePin(t)}
              >
                <Pin
                  size={13}
                  fill={pinned.includes(t) ? "currentColor" : "none"}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className="only-tool"
                onClick={() => onSelectOnly(t)}
                aria-label={`Only ${t}`}
              >
                Only
              </button>
            </div>
          ))}
      </div>
    </section>
  );
}
