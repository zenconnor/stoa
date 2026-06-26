"use client";

import { useState } from "react";

import { config } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";

// Stoa resolves this base URL to the API Worker via stoa.config.json.
const API_URL = config.workerUrl;

interface Item {
  id: string;
  name: string;
}

export default function Page() {
  const [items, setItems] = useState<Item[]>([]);

  async function loadItems() {
    // frontend -> Supabase Auth + the `items` table
    await getSupabase().auth.getSession();
    const { data } = await getSupabase().from("items").select("id, name");
    setItems((data as Item[]) ?? []);
  }

  async function runJob() {
    // frontend -> Cloudflare Worker (which enqueues a job)
    await fetch(`${API_URL}/process`, { method: "POST" });
  }

  return (
    <main style={{ maxWidth: 640, margin: "64px auto", fontFamily: "system-ui" }}>
      <h1>Stoa Starter</h1>
      <p>Next.js → Cloudflare Worker → Queue → Supabase, wired and verifiable.</p>
      <div style={{ display: "flex", gap: 12 }}>
        <button onClick={loadItems}>Load items</button>
        <button onClick={runJob}>Run worker job</button>
      </div>
      <ul>
        {items.map((i) => (
          <li key={i.id}>{i.name}</li>
        ))}
      </ul>
    </main>
  );
}
