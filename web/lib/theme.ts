// Shared high-contrast "schematic" palette. Imported by both the diagram
// (ArchitectureGraph) and the legend (page) so colors never drift apart.

import type { Tier } from "./types";

export interface TierStyle {
  /** Bright border / accent color — the high-contrast element. */
  stroke: string;
  /** Dark solid fill behind the node. */
  fill: string;
  /** Tinted header bar background. */
  header: string;
  /** Short uppercase label shown in the node header and legend. */
  chip: string;
}

export const TIER_STYLE: Record<Tier, TierStyle> = {
  // Application architecture
  client:   { stroke: "#5aa2ff", fill: "#0c1d33", header: "#13335c", chip: "Frontend"   },
  function: { stroke: "#ffb224", fill: "#2a1d05", header: "#4a3409", chip: "Serverless" },
  service:  { stroke: "#3ddc97", fill: "#08291b", header: "#0e4631", chip: "Service"    },
  database: { stroke: "#c77dff", fill: "#1d0f2b", header: "#3a1d54", chip: "Database"    },
  // Cloudflare resources (Cloudflare orange for Workers, cyan/violet for the rest)
  worker:   { stroke: "#f6821f", fill: "#2e1a05", header: "#5a3208", chip: "Worker"  },
  queue:    { stroke: "#38bdf8", fill: "#08222e", header: "#0b3a4d", chip: "Queue"   },
  storage:  { stroke: "#a78bfa", fill: "#190f2e", header: "#2f1d54", chip: "Storage" },
  // Supabase resources (Supabase green for tables, distinct hues for the rest)
  table:         { stroke: "#3ecf8e", fill: "#07261a", header: "#0c4430", chip: "Table"   },
  rpc:           { stroke: "#fbbf24", fill: "#2a1d05", header: "#4a3409", chip: "Function" },
  edge_function: { stroke: "#38bdf8", fill: "#08222e", header: "#0b3a4d", chip: "Edge Fn"  },
  sb_storage:    { stroke: "#a78bfa", fill: "#190f2e", header: "#2f1d54", chip: "Bucket"   },
  auth:          { stroke: "#f472b6", fill: "#2e0f1f", header: "#54183a", chip: "Auth"     },
};

// Verification status colors for the Blueprint view.
export const STATUS_STYLE = {
  verified: { stroke: "#3ddc97", glow: "rgba(61,220,151,0.45)", glyph: "✓", label: "Verified" },
  drift:    { stroke: "#ff5d6c", glow: "rgba(255,93,108,0.40)", glyph: "✕", label: "Drift" },
  unknown:  { stroke: "#8a97a8", glow: "rgba(138,151,168,0.00)", glyph: "?", label: "Unverified" },
} as const;

// Neutral schematic colors used across the canvas.
export const SCHEMATIC = {
  canvas:     "#0a0e16", // near-black blueprint background
  gridFine:   "#141d2b",
  gridCoarse: "#1f2c40",
  wire:       "#b4c2d6", // bright connector lines (high contrast on dark)
  fkWire:     "#4a5670", // dimmed data-model (foreign-key) links
  wireLabel:  "#dbe4f0",
  labelBg:    "#0a0e16",
  labelBorder:"#2a3850",
  nodeTitle:  "#f2f6fc",
  nodeTech:   "#aeb9cb",
} as const;

// Legend draw order (left -> right), matching the typical data flow.
export const TIER_ORDER: Tier[] = ["client", "function", "service", "database"];

// Cloudflare view legend order.
export const CF_TIER_ORDER: Tier[] = ["worker", "queue", "storage"];

// Supabase view legend order.
export const SB_TIER_ORDER: Tier[] = ["table", "rpc", "edge_function", "sb_storage", "auth"];
