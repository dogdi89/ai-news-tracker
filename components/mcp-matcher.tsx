"use client";

import { useRef, useState } from "react";
import { FileJson, Upload, X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { matchToolsFromConfig } from "@/lib/tool-registry";
import type { ToolName } from "@/types/radar";

export function Matcher({ onMatch }: { onMatch: (names: ToolName[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [matched, setMatched] = useState<ToolName[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function analyze(value: string) {
    setText(value);
    setError("");
    setMatched(null);
    try {
      setMatched(matchToolsFromConfig(value));
    } catch {
      setError("Add a valid JSON file or JSON content.");
    }
  }

  async function load(file?: File) {
    if (file) analyze(await file.text());
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setText("");
          setError("");
          setMatched(null);
          if (fileRef.current) fileRef.current.value = "";
        }
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="primary">
          <FileJson size={16} aria-hidden="true" /> <span>Match mcp.json</span>
        </button>
      </DialogTrigger>
      <DialogContent className="modal" showCloseButton={false}>
        <DialogTitle>Match your tools</DialogTitle>
        <DialogDescription>
          Add an mcp.json or package.json file to select matching tools.
        </DialogDescription>
        <DialogClose className="close" aria-label="Close">
          <X size={18} />
        </DialogClose>
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void load(e.dataTransfer.files[0]);
          }}
        >
          <Upload size={20} aria-hidden="true" />
          <strong>Drag a file here</strong>
          <span>
            or{" "}
            <button type="button" onClick={() => fileRef.current?.click()}>
              choose a file
            </button>
          </span>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void load(e.target.files?.[0])}
          />
        </div>
        <div className="or">
          <span />
          or paste JSON below
          <span />
        </div>
        <textarea
          aria-label="Paste mcp.json or package.json content"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMatched(null);
            setError("");
          }}
          placeholder={'{\n  "mcpServers": { ... }\n}'}
        />
        <div className="privacy">
          Your file is processed locally in this browser and is never uploaded.
        </div>
        {error && <p className="error">{error}</p>}
        {matched && (
          <p className="match-result">
            {matched.length
              ? `Tools found: ${matched.join(", ")}`
              : "No known tools found. Try another file."}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => analyze(text)}
          >
            Scan content
          </button>
          {matched && matched.length > 0 && (
            <DialogClose asChild>
              <button
                type="button"
                className="primary"
                onClick={() => onMatch(matched)}
              >
                Select tools
              </button>
            </DialogClose>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
