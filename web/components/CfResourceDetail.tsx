"use client";

import { useState } from "react";

import {
  bucketBindingSnippet,
  queueConsumerSnippet,
  queueProducerSnippet,
  workerServiceBindingSnippet,
} from "@/lib/cloudflare/snippets";
import type { CfBucket, CfQueue, CfWorker } from "@/lib/cloudflare/types";

export type Selection =
  | { kind: "worker"; data: CfWorker }
  | { kind: "queue"; data: CfQueue }
  | { kind: "bucket"; data: CfBucket };

function CopyBlock({ label, code, lang = "toml" }: { label: string; code: string; lang?: string }) {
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

export default function CfResourceDetail({
  selection,
  onClose,
}: {
  selection: Selection;
  onClose: () => void;
}) {
  return (
    <section className="cf-detail">
      <div className="cf-detail-head">
        <div>
          <span className="cf-detail-kind">{selection.kind}</span>
          <h3>{selection.data.name}</h3>
        </div>
        <button onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      {selection.kind === "worker" && <WorkerDetail w={selection.data} />}
      {selection.kind === "queue" && <QueueDetail q={selection.data} />}
      {selection.kind === "bucket" && <BucketDetail b={selection.data} />}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="cf-row">
      <span className="cf-row-label">{label}</span>
      <span className="cf-row-value">{children}</span>
    </div>
  );
}

function WorkerDetail({ w }: { w: CfWorker }) {
  return (
    <>
      <div className="cf-rows">
        <Row label="URL">
          {w.url ? (
            <a href={w.url} target="_blank" rel="noreferrer">
              {w.url}
            </a>
          ) : (
            <em>not exposed on workers.dev</em>
          )}
        </Row>
        {w.compatibilityDate && <Row label="Compat date">{w.compatibilityDate}</Row>}
        {w.usageModel && <Row label="Usage model">{w.usageModel}</Row>}
        <Row label="Bindings">
          {w.bindings && w.bindings.length > 0 ? (
            <span className="cf-binding-list">
              {w.bindings.map((b) => (
                <code key={b.name} title={b.target ? `→ ${b.target}` : undefined}>
                  {b.name}
                  <i>{b.type}</i>
                </code>
              ))}
            </span>
          ) : (
            <em>none</em>
          )}
        </Row>
        {w.detailError && <Row label="Detail">⚠ {w.detailError}</Row>}
      </div>

      <CopyBlock
        label="Call from another Worker (wrangler.toml)"
        code={workerServiceBindingSnippet(w)}
      />
      {w.url && (
        <CopyBlock
          label="Call over HTTP"
          lang="js"
          code={`const res = await fetch("${w.url}/...");`}
        />
      )}
    </>
  );
}

function QueueDetail({ q }: { q: CfQueue }) {
  const s = q.settings ?? {};
  return (
    <>
      <div className="cf-rows">
        <Row label="Producers">
          {q.producers
            .map((p) => p.script)
            .filter(Boolean)
            .join(", ") || <em>none</em>}
        </Row>
        <Row label="Consumers">
          {q.consumers
            .map((c) => c.script)
            .filter(Boolean)
            .join(", ") || <em>none</em>}
        </Row>
        {q.backlogMessages != null && (
          <Row label="Backlog">
            {q.backlogMessages} msg{q.backlogMessages === 1 ? "" : "s"}
          </Row>
        )}
        {s.maxBatchSize != null && <Row label="Batch size">{s.maxBatchSize}</Row>}
        {s.maxRetries != null && <Row label="Max retries">{s.maxRetries}</Row>}
        {s.deadLetterQueue && <Row label="Dead-letter">{s.deadLetterQueue}</Row>}
      </div>

      <CopyBlock label="Produce to this queue (wrangler.toml)" code={queueProducerSnippet(q)} />
      <CopyBlock label="Consume from this queue (wrangler.toml)" code={queueConsumerSnippet(q)} />
    </>
  );
}

function BucketDetail({ b }: { b: CfBucket }) {
  return (
    <>
      <div className="cf-rows">
        <Row label="Type">R2 bucket</Row>
        {b.createdOn && <Row label="Created">{new Date(b.createdOn).toLocaleDateString()}</Row>}
      </div>
      <CopyBlock label="Bind to this bucket (wrangler.toml)" code={bucketBindingSnippet(b)} />
    </>
  );
}
