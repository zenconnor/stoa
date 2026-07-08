"use client";

import { useState } from "react";

import {
  bucketSnippet,
  edgeInvokeSnippet,
  rpcSnippet,
  tableInsertSnippet,
  tableSelectSnippet,
} from "@/lib/supabase/snippets";
import type { SbAuth, SbBucket, SbEdgeFunction, SbFunction, SbTable } from "@/lib/supabase/types";

export type SbSelection =
  | { kind: "table"; data: SbTable }
  | { kind: "rpc"; data: SbFunction }
  | { kind: "edge"; data: SbEdgeFunction }
  | { kind: "bucket"; data: SbBucket }
  | { kind: "auth"; data: SbAuth };

function CopyBlock({ label, code, lang = "ts" }: { label: string; code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div className="cf-snippet">
      <div className="cf-snippet-head">
        <span>{label}</span>
        <button onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <pre data-lang={lang}>{code}</pre>
    </div>
  );
}

function title(sel: SbSelection): string {
  switch (sel.kind) {
    case "table":
      return sel.data.name;
    case "rpc":
      return `${sel.data.name}()`;
    case "edge":
      return sel.data.slug;
    case "bucket":
      return sel.data.name;
    case "auth":
      return "Auth";
  }
}

export default function SbResourceDetail({
  selection,
  onClose,
}: {
  selection: SbSelection;
  onClose: () => void;
}) {
  return (
    <section className="cf-detail">
      <div className="cf-detail-head">
        <div>
          <span className="cf-detail-kind">
            {selection.kind === "edge" ? "edge function" : selection.kind}
          </span>
          <h3>{title(selection)}</h3>
        </div>
        <button onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      {selection.kind === "table" && <TableDetail t={selection.data} />}
      {selection.kind === "rpc" && <RpcDetail f={selection.data} />}
      {selection.kind === "edge" && <EdgeDetail e={selection.data} />}
      {selection.kind === "bucket" && <BucketDetail b={selection.data} />}
      {selection.kind === "auth" && <AuthDetail a={selection.data} />}
    </section>
  );
}

function TableDetail({ t }: { t: SbTable }) {
  return (
    <>
      <div className="sb-cols">
        <div className="sb-col sb-col-head">
          <span>column</span>
          <span>type</span>
          <span>null</span>
          <span>pk</span>
        </div>
        {t.columns.map((c) => (
          <div className="sb-col" key={c.name}>
            <span>{c.name}</span>
            <span className="sb-type">{c.type}</span>
            <span>{c.nullable ? "yes" : "—"}</span>
            <span>{c.pk ? "✓" : ""}</span>
          </div>
        ))}
      </div>
      <p className="cf-tip meta" style={{ marginTop: 10 }}>
        RLS: {t.rls ? "enabled" : "disabled"}
      </p>
      <CopyBlock label="Query (supabase-js)" code={tableSelectSnippet(t)} />
      <CopyBlock label="Insert (supabase-js)" code={tableInsertSnippet(t)} />
    </>
  );
}

function RpcDetail({ f }: { f: SbFunction }) {
  return (
    <>
      <div className="cf-rows">
        {f.args && (
          <div className="cf-row">
            <span className="cf-row-label">Arguments</span>
            <span className="cf-row-value">{f.args}</span>
          </div>
        )}
        {f.returns && (
          <div className="cf-row">
            <span className="cf-row-label">Returns</span>
            <span className="cf-row-value">{f.returns}</span>
          </div>
        )}
      </div>
      <CopyBlock label="Call (supabase-js)" code={rpcSnippet(f)} />
    </>
  );
}

function EdgeDetail({ e }: { e: SbEdgeFunction }) {
  return (
    <>
      <div className="cf-rows">
        <div className="cf-row">
          <span className="cf-row-label">URL</span>
          <span className="cf-row-value">
            <a href={e.url} target="_blank" rel="noreferrer">
              {e.url}
            </a>
          </span>
        </div>
        {e.status && (
          <div className="cf-row">
            <span className="cf-row-label">Status</span>
            <span className="cf-row-value">{e.status}</span>
          </div>
        )}
      </div>
      <CopyBlock label="Invoke (supabase-js)" code={edgeInvokeSnippet(e)} />
    </>
  );
}

function BucketDetail({ b }: { b: SbBucket }) {
  return (
    <>
      <div className="cf-rows">
        <div className="cf-row">
          <span className="cf-row-label">Visibility</span>
          <span className="cf-row-value">{b.public ? "public" : "private"}</span>
        </div>
      </div>
      <CopyBlock label="Storage (supabase-js)" code={bucketSnippet(b)} />
    </>
  );
}

function AuthDetail({ a }: { a: SbAuth }) {
  return (
    <>
      <div className="cf-rows">
        <div className="cf-row">
          <span className="cf-row-label">Providers</span>
          <span className="cf-row-value">{a.providers.join(", ") || "none enabled"}</span>
        </div>
      </div>
      <CopyBlock
        label="Sign in (supabase-js)"
        code={`const { data, error } = await supabase.auth.signInWithOtp({\n  email: "user@example.com",\n});`}
      />
    </>
  );
}
