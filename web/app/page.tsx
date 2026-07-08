"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import ArchitectureGraph from "@/components/ArchitectureGraph";
import { STATUS_STYLE } from "@/lib/theme";
import type { BlueprintResult } from "@/lib/architecture/types";

const REFRESH_MS = 6000;

const SOURCE_LABEL: Record<string, string> = {
  code: "Code scan",
  cloudflare: "Cloudflare",
  supabase: "Supabase",
};

export default function BlueprintPage() {
  const [result, setResult] = useState<BlueprintResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const sampleMode = result?.sample ?? false;
  const hasBlueprint = result?.hasBlueprint ?? false;
  // A file exists but has no ```stoa block — verifiable design is absent.
  const fileButNoBlock = (result?.blueprintFileExists ?? false) && !(result?.hasStoaBlock ?? false);

  const load = useCallback(async (sample: boolean) => {
    const url = sample ? "/api/blueprint?sample=1" : "/api/blueprint";
    const res = await fetch(url);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);
    setResult(body as BlueprintResult);
  }, []);

  useEffect(() => {
    (async () => {
      setBusy("init");
      try {
        await load(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    })();
  }, [load]);

  // Auto-refresh so nodes "light up" as Claude Code builds + re-syncs.
  const ref = useRef<() => void>(() => {});
  ref.current = () => {
    if (!sampleMode && busy === null) {
      load(false).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }
  };
  useEffect(() => {
    if (sampleMode || !autoRefresh || !hasBlueprint) return;
    const id = setInterval(() => ref.current(), REFRESH_MS);
    return () => clearInterval(id);
  }, [sampleMode, autoRefresh, hasBlueprint]);

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, []);

  const refresh = () => run("refresh", () => load(sampleMode));
  const loadSample = () => run("sample", () => load(true));
  const exitSample = () => run("exit", () => load(false));
  const generate = () =>
    run("generate", async () => {
      const res = await fetch("/api/blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `${res.status}`);
      setResult(body as BlueprintResult);
    });

  const summary = result?.summary;
  const driftIssues = result?.issues.filter((i) => i.severity === "drift") ?? [];
  const unplannedIssues = result?.issues.filter((i) => i.severity === "unplanned") ?? [];
  // Drift first (something declared is missing), then unplanned (something exists undeclared).
  const allIssues = [...driftIssues, ...unplannedIssues];

  return (
    <div className="wrap">
      <header>
        <h1>Blueprint</h1>
        <p>
          Your intended architecture from <code>architecture.md</code>, verified live against the
          code, Cloudflare &amp; Supabase.
        </p>
      </header>

      {error && <div className="error">{error}</div>}

      {/* Empty state — file exists but has no ```stoa block */}
      {result && !hasBlueprint && !sampleMode && fileButNoBlock && (
        <section className="panel">
          <p className="meta" style={{ marginTop: 0 }}>
            Found <code>{result?.blueprintPath ?? "architecture.md"}</code>, but it has no{" "}
            <code>```stoa</code> block — so there’s nothing to render yet. Stoa diagrams the
            architecture declared in a fenced <code>```stoa</code> block (e.g.{" "}
            <code>frontend:web -&gt; service:api -&gt; table:users</code>).
          </p>
          <p className="meta">
            Ask Claude Code to <em>“generate an architecture.md for this repo”</em> — the Stoa skill
            reads your code and writes the block. Or add one yourself (Stoa won’t overwrite it), or
            preview the format with sample data.
          </p>
          <div className="cf-form-actions">
            <button onClick={loadSample} disabled={busy !== null}>
              {busy === "sample" ? "Loading…" : "Load sample"}
            </button>
          </div>
        </section>
      )}

      {/* Empty state — no architecture.md at all */}
      {result && !hasBlueprint && !sampleMode && !fileButNoBlock && (
        <section className="panel">
          <p className="meta" style={{ marginTop: 0 }}>
            No <code>architecture.md</code> found at the project root or{" "}
            <code>docs/architecture.md</code>. The best way to get one: ask Claude Code to{" "}
            <em>“generate an architecture.md for this repo”</em> — the Stoa skill reads your code
            and writes the <code>```stoa</code> block.
          </p>
          <p className="meta">
            Or scaffold a quick starter here and edit it, or preview the format with sample data.
          </p>
          <div className="cf-form-actions">
            <button className="primary" onClick={generate} disabled={busy !== null}>
              {busy === "generate" ? "Generating…" : "Scaffold a starter"}
            </button>
            <button onClick={loadSample} disabled={busy !== null}>
              {busy === "sample" ? "Loading…" : "Load sample"}
            </button>
          </div>
          <p className="cf-hint">
            The diagram needs only a <code>```stoa</code> block. Connecting Cloudflare/Supabase is
            optional — it verifies and enriches nodes against live resources.
          </p>
        </section>
      )}

      {/* Status block */}
      {result && (hasBlueprint || sampleMode) && (
        <section className="cf-status">
          <div className="cf-status-head">
            <div className="cf-status-id">
              <span className={`cf-dot ${sampleMode ? "warn" : "live"}`} />
              {sampleMode ? (
                <span>
                  <strong>Sample blueprint</strong> — demo data
                </span>
              ) : (
                <span>
                  Verified <strong>{result.architecture.nodes.length}</strong> nodes
                </span>
              )}
            </div>
            <div className="cf-status-actions">
              {!sampleMode && (
                <label className="cf-auto">
                  <input
                    type="checkbox"
                    checked={autoRefresh}
                    onChange={(e) => setAutoRefresh(e.target.checked)}
                  />
                  Auto
                </label>
              )}
              <button onClick={refresh} disabled={busy !== null}>
                {busy === "refresh" ? "Verifying…" : "Re-verify"}
              </button>
              {sampleMode && (
                <button onClick={exitSample} disabled={busy !== null}>
                  Exit sample
                </button>
              )}
            </div>
          </div>

          {summary && (
            <div className="cf-counts">
              <div className="cf-count">
                <span
                  className="cf-count-dot"
                  style={{ background: STATUS_STYLE.verified.stroke }}
                />
                <span className="cf-count-n">{summary.verified}</span>
                <span className="cf-count-label">Verified</span>
              </div>
              <div className="cf-count">
                <span className="cf-count-dot" style={{ background: STATUS_STYLE.drift.stroke }} />
                <span className="cf-count-n">{summary.drift}</span>
                <span className="cf-count-label">Drift</span>
              </div>
              <div className="cf-count">
                <span
                  className="cf-count-dot"
                  style={{ background: STATUS_STYLE.unknown.stroke }}
                />
                <span className="cf-count-n">{summary.unknown}</span>
                <span className="cf-count-label">Unverified</span>
              </div>
              <span className="cf-updated meta">
                verified {new Date(result.verifiedAt).toLocaleTimeString()}
              </span>
            </div>
          )}

          {/* Flow (edge) verification */}
          {result.edgeSummary &&
            result.edgeSummary.confirmed +
              result.edgeSummary.drift +
              result.edgeSummary.unplanned +
              result.edgeSummary.unresolved >
              0 && (
              <div className="bp-flows">
                <span className="bp-flows-label">Flows</span>
                <span style={{ color: STATUS_STYLE.verified.stroke }}>
                  {result.edgeSummary.confirmed} confirmed
                </span>
                <span style={{ color: STATUS_STYLE.drift.stroke }}>
                  {result.edgeSummary.drift} drift
                </span>
                <span style={{ color: "#ffb224" }}>{result.edgeSummary.unplanned} unplanned</span>
                <span className="meta">{result.edgeSummary.unresolved} unresolved</span>
              </div>
            )}

          {/* Which sources were available */}
          <div className="bp-sources">
            {(["code", "cloudflare", "supabase"] as const).map((k) => (
              <span key={k} className={result.sources[k] ? "bp-src on" : "bp-src off"}>
                {result.sources[k] ? "●" : "○"} {SOURCE_LABEL[k]}
              </span>
            ))}
            {!sampleMode && (!result.sources.cloudflare || !result.sources.supabase) && (
              <span className="meta">— Sync those tabs to verify their nodes</span>
            )}
          </div>
        </section>
      )}

      {/* Graph + issues rail */}
      {result && (hasBlueprint || sampleMode) && (
        <>
          <div className="bp-stage">
            <div className="canvas">
              <ArchitectureGraph data={result.architecture} />
            </div>

            {/* Issues rail — a "chain of thought" stream of what Stoa flagged in the design. */}
            <aside className="bp-rail">
              <div className="bp-rail-head">
                <span>Issues</span>
                <span className={`bp-rail-count ${allIssues.length ? "has" : ""}`}>
                  {allIssues.length}
                </span>
              </div>
              {allIssues.length === 0 ? (
                <p className="bp-rail-empty">
                  No issues flagged — the declared design matches what Stoa can verify.
                </p>
              ) : (
                <ol className="bp-thread">
                  {allIssues.map((i, n) => (
                    <li key={n} className={`bp-thread-item ${i.severity}`}>
                      <span className="bp-thread-dot" />
                      <div className="bp-thread-body">
                        <span className="bp-issue-tag">{i.severity.toUpperCase()}</span>
                        <p>{i.message}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </aside>
          </div>

          <div className="legend">
            {(["verified", "drift", "unknown"] as const).map((s) => (
              <span key={s}>
                <i
                  className="swatch"
                  style={{
                    background: "transparent",
                    border: `2px solid ${STATUS_STYLE[s].stroke}`,
                  }}
                />
                {STATUS_STYLE[s].label}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
