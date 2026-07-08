"use client";

import dagre from "@dagrejs/dagre";
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  type Viewport,
  Position,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { SCHEMATIC, STATUS_STYLE, TIER_STYLE } from "@/lib/theme";
import type { Architecture, Tier } from "@/lib/types";

// ---- Visual constants ---------------------------------------------------

const NODE_W = 248;
const NODE_H = 104;
const CANVAS_H = 640; // fixed canvas height in px
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

// ---- Custom node: a labeled schematic block -----------------------------

function TierNode({ data }: NodeProps) {
  const tier = data.tier as Tier;
  const label = data.label as string;
  const tech = data.tech as string;
  const status = data.status as "verified" | "drift" | "unknown" | undefined;
  const s = TIER_STYLE[tier];
  const st = status ? STATUS_STYLE[status] : null;

  // When a status is present (Blueprint view) the border/pins take the status
  // color and verified nodes get a green glow — they "light up".
  const edgeColor = st ? st.stroke : s.stroke;
  const boxShadow = st
    ? status === "verified"
      ? `0 0 0 1px ${st.stroke}, 0 0 16px ${st.glow}`
      : `0 0 0 1px ${st.stroke}`
    : undefined;

  // Square connector "pins" so the block reads like a schematic component.
  const pin = {
    background: edgeColor,
    border: "none",
    borderRadius: 0,
    width: 11,
    height: 14,
  };

  return (
    <>
      <Handle type="target" position={Position.Left} style={pin} />
      <div
        style={{
          width: NODE_W,
          height: NODE_H,
          background: s.fill,
          border: `2px solid ${edgeColor}`,
          borderRadius: 3,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          boxShadow,
        }}
      >
        {/* Header bar — the component's "part label" */}
        <div
          style={{
            background: s.header,
            borderBottom: `1px solid ${edgeColor}`,
            padding: "4px 12px",
            fontFamily: MONO,
            fontSize: 11.5,
            fontWeight: 600,
            letterSpacing: "1.2px",
            color: s.stroke,
            textTransform: "uppercase",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{s.chip}</span>
          {st && (
            <span style={{ color: st.stroke, fontSize: 14 }} title={st.label}>
              {st.glyph}
            </span>
          )}
        </div>
        {/* Body */}
        <div
          style={{
            flex: 1,
            padding: "0 12px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 2,
          }}
        >
          <strong style={{ fontSize: 17.5, color: SCHEMATIC.nodeTitle, lineHeight: 1.2 }}>
            {label}
          </strong>
          <span style={{ fontSize: 12.5, color: SCHEMATIC.nodeTech, fontFamily: MONO }}>
            {tech}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} style={pin} />
    </>
  );
}

const NODE_TYPES = { tier: TierNode };

// Edge (flow) status colors for the Blueprint view.
const EDGE_STATUS = {
  confirmed: STATUS_STYLE.verified.stroke, // green
  drift: STATUS_STYLE.drift.stroke, // red
  unplanned: "#ffb224", // amber/orange
} as const;

// ---- Dagre layout -------------------------------------------------------

interface GraphResult {
  nodes: Node[];
  edges: Edge[];
  graphWidth: number;
  graphHeight: number;
}

function buildGraph(arch: Architecture): GraphResult {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 95, ranksep: 200, marginx: 44, marginy: 36 });

  // Foreign-key links (table -> table) are data-model, not request flow. Keep
  // them out of the rank solver so they don't push tables into extra columns —
  // they're still drawn (dimmed) between wherever their flow edges place them.
  const tierById = new Map(arch.nodes.map((n) => [n.id, n.tier] as const));
  const isFk = (e: { from: string; to: string }) =>
    tierById.get(e.from) === "table" && tierById.get(e.to) === "table";

  for (const n of arch.nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H });
  for (const e of arch.edges) if (!isFk(e)) g.setEdge(e.from, e.to);
  dagre.layout(g);

  const nodes: Node[] = arch.nodes.map((n) => {
    const { x, y } = g.node(n.id);
    return {
      id: n.id,
      type: "tier",
      position: { x: x - NODE_W / 2, y: y - NODE_H / 2 },
      data: { ...n },
      draggable: false,
    };
  });

  const edges: Edge[] = arch.edges.map((e, i) => {
    // FK (data-model) links render dim/thin/dashed so they recede behind flows.
    const fk = isFk(e);
    // Color verified flows: green (confirmed), red (drift), orange (unplanned),
    // neutral wire (unresolved / no status); FK links use the dimmed tone.
    const wire = fk
      ? SCHEMATIC.fkWire
      : e.status === "confirmed"
        ? EDGE_STATUS.confirmed
        : e.status === "drift"
          ? EDGE_STATUS.drift
          : e.status === "unplanned"
            ? EDGE_STATUS.unplanned
            : SCHEMATIC.wire;
    const dashed = fk || e.status === "drift" || e.status === "unplanned";
    return {
      id: `e-${i}`,
      source: e.from,
      target: e.to,
      label: e.label,
      // "step" = pure right-angle routing — the schematic / wiring-diagram look.
      type: "step",
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: wire,
        width: fk ? 14 : 22,
        height: fk ? 14 : 22,
      },
      style: {
        stroke: wire,
        strokeWidth: fk ? 2 : 3.5,
        ...(fk ? { opacity: 0.75 } : {}),
        ...(dashed ? { strokeDasharray: fk ? "5 5" : "8 5" } : {}),
      },
      labelStyle: { fill: SCHEMATIC.wireLabel, fontSize: 12.5, fontFamily: MONO },
      labelBgStyle: { fill: SCHEMATIC.labelBg, stroke: SCHEMATIC.labelBorder, strokeWidth: 1 },
      labelBgPadding: [5, 6] as [number, number],
      labelBgBorderRadius: 2,
    };
  });

  const gl = g.graph() as { width?: number; height?: number };
  return { nodes, edges, graphWidth: gl.width ?? 600, graphHeight: gl.height ?? 260 };
}

// ---- Viewport calculation -----------------------------------------------

function fitViewport(
  containerW: number,
  containerH: number,
  graphW: number,
  graphH: number,
): Viewport {
  // Fit the graph, but never shrink below a readable floor — bigger blocks/text
  // matter more than seeing everything at once (the user can pan/zoom). When the
  // graph overflows at the floor zoom, anchor to the top-left so the entry point
  // (frontend) stays in view; otherwise center it.
  const zoom = Math.max(
    0.65,
    Math.min((containerW / graphW) * 0.94, (containerH / graphH) * 0.94, 1),
  );
  return {
    x: Math.max(20, (containerW - graphW * zoom) / 2),
    y: Math.max(20, (containerH - graphH * zoom) / 2),
    zoom,
  };
}

// ---- Canvas ----------------------------------------------------------------

function GraphCanvas({
  nodes,
  edges,
  viewport,
  onSelect,
}: {
  nodes: Node[];
  edges: Edge[];
  viewport: Viewport;
  onSelect?: (id: string) => void;
}) {
  return (
    <ReactFlow
      key={`${viewport.x.toFixed(1)}-${viewport.y.toFixed(1)}-${viewport.zoom.toFixed(3)}-${nodes.length}`}
      defaultNodes={nodes}
      defaultEdges={edges}
      defaultViewport={viewport}
      nodeTypes={NODE_TYPES}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={!!onSelect}
      onNodeClick={onSelect ? (_, node) => onSelect(node.id) : undefined}
      panOnDrag
      zoomOnScroll
      minZoom={0.2}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
      style={onSelect ? { cursor: "pointer" } : undefined}
    >
      {/* Dual-layer blueprint grid: fine + coarse */}
      <Background
        id="fine"
        variant={BackgroundVariant.Lines}
        gap={19}
        lineWidth={0.5}
        color={SCHEMATIC.gridFine}
      />
      <Background
        id="coarse"
        variant={BackgroundVariant.Lines}
        gap={95}
        lineWidth={1}
        color={SCHEMATIC.gridCoarse}
      />
      <Controls
        showInteractive={false}
        style={{
          background: SCHEMATIC.canvas,
          border: `1px solid ${SCHEMATIC.labelBorder}`,
          borderRadius: 2,
        }}
      />
    </ReactFlow>
  );
}

// ---- Public export ---------------------------------------------------------

export default function ArchitectureGraph({
  data,
  onSelect,
  height = CANVAS_H,
}: {
  data: Architecture;
  /** When provided, nodes become clickable and this fires with the node id. */
  onSelect?: (id: string) => void;
  /** Canvas height in px (defaults to the full-page canvas). */
  height?: number;
}) {
  const { nodes, edges, graphWidth, graphHeight } = useMemo(() => buildGraph(data), [data]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });

  useLayoutEffect(() => {
    if (!containerRef.current) return;
    const { offsetWidth, offsetHeight } = containerRef.current;
    setViewport(fitViewport(offsetWidth, offsetHeight, graphWidth, graphHeight));
  }, [graphWidth, graphHeight]);

  return (
    <div ref={containerRef} style={{ height, width: "100%" }}>
      <ReactFlowProvider>
        <GraphCanvas nodes={nodes} edges={edges} viewport={viewport} onSelect={onSelect} />
      </ReactFlowProvider>
    </div>
  );
}
