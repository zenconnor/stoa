"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import ArchitectureGraph from "@/components/ArchitectureGraph";
import SbResourceDetail, { type SbSelection } from "@/components/SbResourceDetail";
import { SB_TIER_ORDER, TIER_STYLE } from "@/lib/theme";
import { clientInitSnippet } from "@/lib/supabase/snippets";
import type { SbConnection, SbProject, SbResources } from "@/lib/supabase/types";
import type { Architecture } from "@/lib/types";

interface ResourcesResult {
  resources: SbResources;
  architecture: Architecture;
  sample: boolean;
}

const SB_LABEL: Record<string, string> = {
  table: "Tables",
  rpc: "Functions",
  edge_function: "Edge Functions",
  sb_storage: "Buckets",
  auth: "Auth",
};

const REFRESH_MS = 30000;

function resolveSelection(id: string, res: SbResources): SbSelection | null {
  const idx = id.indexOf(":");
  const kind = idx === -1 ? id : id.slice(0, idx);
  const name = idx === -1 ? "" : id.slice(idx + 1);
  if (kind === "table") {
    const data = res.tables.find((t) => t.name === name);
    return data ? { kind: "table", data } : null;
  }
  if (kind === "rpc") {
    const data = res.functions.find((f) => f.name === name);
    return data ? { kind: "rpc", data } : null;
  }
  if (kind === "fn") {
    const data = res.edgeFunctions.find((f) => f.slug === name);
    return data ? { kind: "edge", data } : null;
  }
  if (kind === "bucket") {
    const data = res.buckets.find((b) => b.name === name);
    return data ? { kind: "bucket", data } : null;
  }
  if (kind === "auth" && res.auth) return { kind: "auth", data: res.auth };
  return null;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* unavailable */
        }
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export default function SupabasePage() {
  const [conn, setConn] = useState<SbConnection | null>(null);
  const [result, setResult] = useState<ResourcesResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [token, setToken] = useState("");
  const [projectRef, setProjectRef] = useState("");
  const [projectChoices, setProjectChoices] = useState<SbProject[] | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const connected = conn?.connected ?? false;
  const sampleMode = result?.sample ?? false;

  const fetchResources = useCallback(async (sample = false) => {
    const url = sample ? "/api/supabase/resources?sample=1" : "/api/supabase/resources";
    const res = await fetch(url);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);
    setResult(body as ResourcesResult);
  }, []);

  const loadConnection = useCallback(async () => {
    const res = await fetch("/api/supabase/connection");
    const body = (await res.json()) as SbConnection;
    setConn(body);
    if (body.projects && !body.connected) setProjectChoices(body.projects);
    return body;
  }, []);

  useEffect(() => {
    (async () => {
      setBusy("init");
      try {
        const c = await loadConnection();
        if (c.connected) await fetchResources(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    })();
  }, [loadConnection, fetchResources]);

  const refreshRef = useRef<() => void>(() => {});
  refreshRef.current = () => {
    if (connected && !sampleMode && busy === null) {
      fetchResources(false).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }
  };
  useEffect(() => {
    if (!connected || sampleMode || !autoRefresh) return;
    const id = setInterval(() => refreshRef.current(), REFRESH_MS);
    return () => clearInterval(id);
  }, [connected, sampleMode, autoRefresh]);

  async function connect(useRef?: string) {
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch("/api/supabase/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, projectRef: useRef ?? (projectRef || undefined) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);
      const c = body as SbConnection;
      if (!c.connected && c.projects) {
        setProjectChoices(c.projects);
        return;
      }
      setProjectChoices(null);
      setConn(c);
      setToken("");
      await fetchResources(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    setBusy("disconnect");
    setError(null);
    try {
      await fetch("/api/supabase/connection", { method: "DELETE" });
      setConn({ connected: false, source: null, project: null });
      setResult(null);
      setProjectChoices(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function loadSample() {
    setBusy("sample");
    setError(null);
    try {
      await fetchResources(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function refresh() {
    setBusy("refresh");
    setError(null);
    try {
      await fetchResources(sampleMode);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function syncToProject() {
    setBusy("sync");
    setError(null);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/supabase/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sample: sampleMode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);
      setSyncMsg(`Wrote ${body.wrote.join(" + ")} to the project root.`);
      setTimeout(() => setSyncMsg(null), 6000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const counts = result
    ? {
        table: result.resources.tables.length,
        rpc: result.resources.functions.length,
        edge_function: result.resources.edgeFunctions.length,
        sb_storage: result.resources.buckets.length,
        auth: result.resources.auth?.providers.length ?? 0,
      }
    : null;

  const selection = result && selectedId ? resolveSelection(selectedId, result.resources) : null;

  // Connection info for the client-init card (sample mode uses placeholders).
  const url = sampleMode ? "https://sampleref.supabase.co" : conn?.url;
  const anonKey = sampleMode ? "<anon-key>" : conn?.anonKey;

  return (
    <div className="wrap">
      <header>
        <h1>Supabase</h1>
        <p>Connect with a personal access token to see your tables, functions &amp; storage.</p>
      </header>

      {error && <div className="error">{error}</div>}

      {/* Connection panel */}
      {!connected && !sampleMode && (
        <section className="panel">
          {!projectChoices ? (
            <form
              className="cf-form"
              onSubmit={(e) => {
                e.preventDefault();
                connect();
              }}
            >
              <label className="cf-field">
                <span>Supabase personal access token</span>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="paste your access token (sbp_…)"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="cf-field">
                <span>
                  Project ref <em>(optional)</em>
                </span>
                <input
                  type="text"
                  value={projectRef}
                  onChange={(e) => setProjectRef(e.target.value)}
                  placeholder="auto-detect / pick if blank"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <div className="cf-form-actions">
                <button className="primary" type="submit" disabled={busy !== null || !token}>
                  {busy === "connect" ? "Connecting…" : "Connect"}
                </button>
                <button type="button" onClick={loadSample} disabled={busy !== null}>
                  {busy === "sample" ? "Loading…" : "Load sample data"}
                </button>
              </div>
              <p className="cf-hint">
                Create a token at{" "}
                <a
                  href="https://supabase.com/dashboard/account/tokens"
                  target="_blank"
                  rel="noreferrer"
                >
                  supabase.com/dashboard/account/tokens
                </a>{" "}
                (or run <code>supabase login</code> and Stoa will pick it up). The token is stored
                locally and only used to call Supabase. A personal access token has full account
                access — treat it like a password.
              </p>
            </form>
          ) : (
            <div className="cf-form">
              <p className="meta">Token valid — choose a project:</p>
              <div className="cf-account-list">
                {projectChoices.map((p) => (
                  <button
                    key={p.ref}
                    onClick={() => connect(p.ref)}
                    disabled={busy !== null}
                    className="cf-account"
                  >
                    <strong>{p.name}</strong>
                    <span className="meta">
                      {p.ref}
                      {p.region ? ` · ${p.region}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Status block */}
      {(connected || sampleMode) && (
        <section className="cf-status">
          <div className="cf-status-head">
            <div className="cf-status-id">
              <span className={`cf-dot ${sampleMode ? "warn" : "live"}`} />
              {sampleMode ? (
                <span>
                  <strong>Sample data</strong> — not a live connection
                </span>
              ) : (
                <span>
                  Project <strong>{conn?.project?.name ?? "Supabase"}</strong>
                  {conn?.source && conn.source !== "session" && (
                    <em className="cf-badge">{conn.source}</em>
                  )}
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
                {busy === "refresh" ? "Refreshing…" : "Refresh"}
              </button>
              <button className="primary" onClick={syncToProject} disabled={busy !== null}>
                {busy === "sync" ? "Writing…" : "Sync to project"}
              </button>
              {sampleMode ? (
                <button onClick={() => setResult(null)} disabled={busy !== null}>
                  Exit sample
                </button>
              ) : (
                <button onClick={disconnect} disabled={busy !== null}>
                  Disconnect
                </button>
              )}
            </div>
          </div>

          {counts && (
            <div className="cf-counts">
              {SB_TIER_ORDER.map((tier) => {
                const s = TIER_STYLE[tier];
                const n = counts[tier as keyof typeof counts];
                return (
                  <div key={tier} className="cf-count">
                    <span className="cf-count-dot" style={{ background: s.stroke }} />
                    <span className="cf-count-n">{n}</span>
                    <span className="cf-count-label">{SB_LABEL[tier]}</span>
                  </div>
                );
              })}
              {result && (
                <span className="cf-updated meta">
                  updated {new Date(result.resources.fetchedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          )}

          {syncMsg && <div className="cf-sync-msg">✓ {syncMsg}</div>}

          {result && result.resources.warnings.length > 0 && (
            <div className="cf-warnings">
              {result.resources.warnings.map((w, i) => (
                <div key={i}>⚠ {w}</div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Client-init / keys card */}
      {(connected || sampleMode) && url && (
        <section className="cf-detail" style={{ marginTop: 16 }}>
          <div className="cf-rows">
            <div className="cf-row">
              <span className="cf-row-label">Project URL</span>
              <span className="cf-row-value">{url}</span>
            </div>
            <div className="cf-row">
              <span className="cf-row-label">anon key</span>
              <span className="cf-row-value" style={{ wordBreak: "break-all" }}>
                {anonKey ?? <em>unavailable</em>}
              </span>
            </div>
            <div className="cf-row">
              <span className="cf-row-label">service_role</span>
              <span className="cf-row-value">
                <em>kept on the server, never shown — use a server-side env var if you need it</em>
              </span>
            </div>
          </div>
          <div className="cf-snippet">
            <div className="cf-snippet-head">
              <span>Initialize client (supabase-js)</span>
              <CopyButton text={clientInitSnippet({ name: "", url, anonKey })} />
            </div>
            <pre>{clientInitSnippet({ name: "", url, anonKey })}</pre>
          </div>
        </section>
      )}

      {/* Diagram */}
      {result && (
        <>
          <div className="canvas">
            {result.architecture.nodes.length > 0 ? (
              <ArchitectureGraph data={result.architecture} onSelect={setSelectedId} />
            ) : (
              <p className="cf-empty meta">
                No tables found in the public schema. Create a table, or check that your token can
                read the database.
              </p>
            )}
          </div>

          {result.architecture.nodes.length > 0 && (
            <p className="cf-tip meta">
              Click any block for its schema and ready-to-paste supabase-js calls.
            </p>
          )}

          {selection && (
            <SbResourceDetail selection={selection} onClose={() => setSelectedId(null)} />
          )}

          <div className="legend">
            {SB_TIER_ORDER.map((tier) => {
              const s = TIER_STYLE[tier];
              return (
                <span key={tier}>
                  <i
                    className="swatch"
                    style={{ background: s.fill, border: `2px solid ${s.stroke}` }}
                  />
                  {SB_LABEL[tier]}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
