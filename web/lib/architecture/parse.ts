// Parser for the `architecture.md` blueprint DSL.
//
// The DSL lives in a fenced ```stoa block. Each line is a flow of typed nodes:
//
//   frontend:web "Next.js Frontend"
//   web -> worker:api-gateway "API Gateway" -> table:users "Users"
//   api-gateway -> queue:image-jobs
//
// Tokens are `type:id` (type optional after first mention) with an optional
// "Label". `->` chains create edges between consecutive nodes. `#` starts a
// comment. Pure / no Node APIs, so it is safe on both client and server.

import type { IntendedArchitecture, IntendedEdge, IntendedNode } from "./types";

const TOKEN_RE = /^(?:(\w+):)?([A-Za-z0-9_-]+)(?:\s+"([^"]*)")?$/;

/** Extract the ```stoa ... ``` block from a markdown document. */
export function extractBlueprintBlock(md: string): string | null {
  const m = md.match(/```stoa\s*\n([\s\S]*?)```/);
  return m ? m[1] : null;
}

export function parseBlueprint(md: string): IntendedArchitecture {
  // Require a fenced ```stoa block. Without one there is no blueprint — never
  // fall back to scraping the whole document, which turns prose, ASCII-diagram
  // arrowheads, and table names into spurious nodes.
  const block = extractBlueprintBlock(md);
  if (block === null) return { nodes: [], edges: [] };
  const nodes = new Map<string, IntendedNode>();
  const edges: IntendedEdge[] = [];

  const register = (token: string): string | null => {
    const t = token.trim();
    if (!t) return null;
    const m = t.match(TOKEN_RE);
    if (!m) return null;
    const [, type, id, label] = m;
    const existing = nodes.get(id);
    if (existing) {
      if (type) existing.type = type;
      if (label) existing.label = label;
    } else {
      nodes.set(id, { id, type: type ?? "unknown", label: label || id });
    }
    return id;
  };

  for (const rawLine of block.split("\n")) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const parts = line.split("->").map((p) => p.trim());
    const ids = parts.map(register);
    for (let i = 0; i < ids.length - 1; i++) {
      const from = ids[i];
      const to = ids[i + 1];
      if (from && to) edges.push({ from, to });
    }
  }

  return { nodes: [...nodes.values()], edges };
}
