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

// Colors are CSS variables (defined for both light & dark in globals.css under
// :root and :root[data-theme="dark"]). React Flow applies stroke/fill via inline
// `style`, so var() resolves — toggling data-theme recolors the whole diagram
// with no re-render, and these importers never need to know the active theme.
export const TIER_STYLE: Record<Tier, TierStyle> = {
  // Application architecture
  client: {
    stroke: "var(--t-client-stroke)",
    fill: "var(--t-client-fill)",
    header: "var(--t-client-header)",
    chip: "Frontend",
  },
  function: {
    stroke: "var(--t-function-stroke)",
    fill: "var(--t-function-fill)",
    header: "var(--t-function-header)",
    chip: "Serverless",
  },
  service: {
    stroke: "var(--t-service-stroke)",
    fill: "var(--t-service-fill)",
    header: "var(--t-service-header)",
    chip: "Service",
  },
  database: {
    stroke: "var(--t-database-stroke)",
    fill: "var(--t-database-fill)",
    header: "var(--t-database-header)",
    chip: "Database",
  },
  // Cloudflare resources
  worker: {
    stroke: "var(--t-worker-stroke)",
    fill: "var(--t-worker-fill)",
    header: "var(--t-worker-header)",
    chip: "Worker",
  },
  queue: {
    stroke: "var(--t-queue-stroke)",
    fill: "var(--t-queue-fill)",
    header: "var(--t-queue-header)",
    chip: "Queue",
  },
  storage: {
    stroke: "var(--t-storage-stroke)",
    fill: "var(--t-storage-fill)",
    header: "var(--t-storage-header)",
    chip: "Storage",
  },
  // Supabase resources
  table: {
    stroke: "var(--t-table-stroke)",
    fill: "var(--t-table-fill)",
    header: "var(--t-table-header)",
    chip: "Table",
  },
  rpc: {
    stroke: "var(--t-rpc-stroke)",
    fill: "var(--t-rpc-fill)",
    header: "var(--t-rpc-header)",
    chip: "Function",
  },
  edge_function: {
    stroke: "var(--t-edge_function-stroke)",
    fill: "var(--t-edge_function-fill)",
    header: "var(--t-edge_function-header)",
    chip: "Edge Fn",
  },
  sb_storage: {
    stroke: "var(--t-sb_storage-stroke)",
    fill: "var(--t-sb_storage-fill)",
    header: "var(--t-sb_storage-header)",
    chip: "Bucket",
  },
  auth: {
    stroke: "var(--t-auth-stroke)",
    fill: "var(--t-auth-fill)",
    header: "var(--t-auth-header)",
    chip: "Auth",
  },
};

// Verification status colors for the Blueprint view.
export const STATUS_STYLE = {
  verified: {
    stroke: "var(--st-verified)",
    glow: "var(--st-verified-glow)",
    glyph: "✓",
    label: "Verified",
  },
  drift: { stroke: "var(--st-drift)", glow: "var(--st-drift-glow)", glyph: "✕", label: "Drift" },
  unknown: {
    stroke: "var(--st-unknown)",
    glow: "var(--st-unknown-glow)",
    glyph: "?",
    label: "Unverified",
  },
} as const;

// Neutral schematic colors used across the canvas.
export const SCHEMATIC = {
  canvas: "var(--sc-canvas)",
  gridFine: "var(--sc-grid-fine)",
  gridCoarse: "var(--sc-grid-coarse)",
  wire: "var(--sc-wire)",
  fkWire: "var(--sc-fk-wire)",
  wireLabel: "var(--sc-wire-label)",
  labelBg: "var(--sc-label-bg)",
  labelBorder: "var(--sc-label-border)",
  nodeTitle: "var(--sc-node-title)",
  nodeTech: "var(--sc-node-tech)",
} as const;

// Legend draw order (left -> right), matching the typical data flow.
export const TIER_ORDER: Tier[] = ["client", "function", "service", "database"];

// Cloudflare view legend order.
export const CF_TIER_ORDER: Tier[] = ["worker", "queue", "storage"];

// Supabase view legend order.
export const SB_TIER_ORDER: Tier[] = ["table", "rpc", "edge_function", "sb_storage", "auth"];
