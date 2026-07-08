"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import ArchitectureGraph from "@/components/ArchitectureGraph";
import CfResourceDetail, { type Selection } from "@/components/CfResourceDetail";
import { CF_TIER_ORDER, TIER_STYLE } from "@/lib/theme";
import type { CfAccount, CfConnection, CfResources } from "@/lib/cloudflare/types";
import type { Architecture } from "@/lib/types";

function resolveSelection(id: string, res: CfResources): Selection | null {
  const idx = id.indexOf(":");
  const kind = id.slice(0, idx);
  const name = id.slice(idx + 1);
  if (kind === "worker") {
    const data = res.workers.find((w) => w.name === name);
    return data ? { kind: "worker", data } : null;
  }
  if (kind === "queue") {
    const data = res.queues.find((q) => q.name === name);
    return data ? { kind: "queue", data } : null;
  }
  if (kind === "bucket") {
    const data = res.buckets.find((b) => b.name === name);
    return data ? { kind: "bucket", data } : null;
  }
  return null;
}

interface ResourcesResult {
  resources: CfResources;
  architecture: Architecture;
  sample: boolean;
}

const CF_LABEL: Record<string, string> = {
  worker: "Workers",
  queue: "Queues",
  storage: "Storage (R2)",
};

const REFRESH_MS = 20000;

export default function CloudflarePage() {
  const [conn, setConn] = useState<CfConnection | null>(null);
  const [result, setResult] = useState<ResourcesResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Connect form state
  const [token, setToken] = useState("");
  const [accountId, setAccountId] = useState("");
  const [accountChoices, setAccountChoices] = useState<CfAccount[] | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Detail panel + export
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const connected = conn?.connected ?? false;
  const sampleMode = result?.sample ?? false;

  // ---- API helpers --------------------------------------------------------

  const fetchResources = useCallback(async (sample = false) => {
    const url = sample ? "/api/cloudflare/resources?sample=1" : "/api/cloudflare/resources";
    const res = await fetch(url);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);
    setResult(body as ResourcesResult);
  }, []);

  const loadConnection = useCallback(async () => {
    const res = await fetch("/api/cloudflare/connection");
    const body = (await res.json()) as CfConnection;
    setConn(body);
    return body;
  }, []);

  // Initial load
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

  // Auto-refresh while connected (not in sample mode)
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

  // ---- Actions ------------------------------------------------------------

  async function connect(useAccountId?: string) {
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch("/api/cloudflare/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, accountId: useAccountId ?? (accountId || undefined) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `${res.status} ${res.statusText}`);

      const c = body as CfConnection;
      if (!c.connected && c.accounts) {
        // Token valid, multiple accounts — show picker.
        setAccountChoices(c.accounts);
        return;
      }
      setAccountChoices(null);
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
      await fetch("/api/cloudflare/connection", { method: "DELETE" });
      setConn({ connected: false, source: null, account: null });
      setResult(null);
      setAccountChoices(null);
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
      const res = await fetch("/api/cloudflare/export", {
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

  // ---- Derived counts -----------------------------------------------------

  const counts = result
    ? {
        worker: result.resources.workers.length,
        queue: result.resources.queues.length,
        storage: result.resources.buckets.length,
      }
    : null;

  const backlogTotal = result
    ? result.resources.queues.reduce((sum, q) => sum + (q.backlogMessages ?? 0), 0)
    : 0;
  const backlogKnown = result?.resources.queues.some((q) => q.backlogMessages != null) ?? false;

  const selection = result && selectedId ? resolveSelection(selectedId, result.resources) : null;

  // ---- Render -------------------------------------------------------------

  return (
    <div className="wrap">
      <header>
        <h1>Cloudflare</h1>
        <p>Connect with an API token to see your Workers, Queues &amp; Storage live.</p>
      </header>

      {error && <div className="error">{error}</div>}

      {/* Connection panel */}
      {!connected && !sampleMode && (
        <section className="panel">
          {!accountChoices ? (
            <form
              className="cf-form"
              onSubmit={(e) => {
                e.preventDefault();
                connect();
              }}
            >
              <label className="cf-field">
                <span>Cloudflare API token</span>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="paste your Cloudflare API token"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="cf-field">
                <span>
                  Account ID <em>(optional)</em>
                </span>
                <input
                  type="text"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  placeholder="auto-detect if blank"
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
                Create a token with <code>Workers Scripts:Read</code>, <code>Queues:Read</code> and{" "}
                <code>Workers R2 Storage:Read</code> at{" "}
                <a
                  href="https://dash.cloudflare.com/profile/api-tokens"
                  target="_blank"
                  rel="noreferrer"
                >
                  dash.cloudflare.com/profile/api-tokens
                </a>
                . The token is stored locally on this machine and never leaves it except to call
                Cloudflare.
              </p>
            </form>
          ) : (
            <div className="cf-form">
              <p className="meta">Token valid — choose an account:</p>
              <div className="cf-account-list">
                {accountChoices.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => connect(a.id)}
                    disabled={busy !== null}
                    className="cf-account"
                  >
                    <strong>{a.name}</strong>
                    <span className="meta">{a.id}</span>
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
                  Connected to <strong>{conn?.account?.name ?? "Cloudflare"}</strong>
                  {conn?.source === "env" && <em className="cf-badge">env</em>}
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
              {CF_TIER_ORDER.map((tier) => {
                const s = TIER_STYLE[tier];
                const n = counts[tier as keyof typeof counts];
                return (
                  <div key={tier} className="cf-count">
                    <span className="cf-count-dot" style={{ background: s.stroke }} />
                    <span className="cf-count-n">{n}</span>
                    <span className="cf-count-label">{CF_LABEL[tier]}</span>
                  </div>
                );
              })}
              {backlogKnown && (
                <div className="cf-count">
                  <span className="cf-count-dot" style={{ background: "#ffb224" }} />
                  <span className="cf-count-n">{backlogTotal}</span>
                  <span className="cf-count-label">Backlog (msgs)</span>
                </div>
              )}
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

      {/* Diagram */}
      {result && (
        <>
          <div className="canvas">
            {result.architecture.nodes.length > 0 ? (
              <ArchitectureGraph data={result.architecture} onSelect={setSelectedId} />
            ) : (
              <p className="cf-empty meta">
                No Workers or Queues found for this account. Deploy a Worker, or check that your
                token has the required read permissions.
              </p>
            )}
          </div>

          {result.architecture.nodes.length > 0 && (
            <p className="cf-tip meta">
              Click any block for its details and ready-to-paste binding config.
            </p>
          )}

          {selection && (
            <CfResourceDetail selection={selection} onClose={() => setSelectedId(null)} />
          )}

          <div className="legend">
            {CF_TIER_ORDER.map((tier) => {
              const s = TIER_STYLE[tier];
              return (
                <span key={tier}>
                  <i
                    className="swatch"
                    style={{ background: s.fill, border: `2px solid ${s.stroke}` }}
                  />
                  {CF_LABEL[tier]}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
