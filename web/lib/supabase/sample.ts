// Notional Supabase project, used by "Load sample data" so the schema diagram
// and exports are demonstrable without real credentials.

import type { SbResources } from "./types";

export function sampleResources(): SbResources {
  return {
    tables: [
      {
        name: "users",
        schema: "public",
        rls: true,
        columns: [
          { name: "id", type: "uuid", nullable: false, pk: true },
          { name: "email", type: "text", nullable: false, pk: false },
          { name: "created_at", type: "timestamptz", nullable: false, pk: false },
        ],
      },
      {
        name: "projects",
        schema: "public",
        rls: true,
        columns: [
          { name: "id", type: "uuid", nullable: false, pk: true },
          { name: "owner_id", type: "uuid", nullable: false, pk: false },
          { name: "name", type: "text", nullable: false, pk: false },
        ],
      },
      {
        name: "tasks",
        schema: "public",
        rls: false,
        columns: [
          { name: "id", type: "bigint", nullable: false, pk: true },
          { name: "project_id", type: "uuid", nullable: false, pk: false },
          { name: "title", type: "text", nullable: false, pk: false },
          { name: "done", type: "boolean", nullable: false, pk: false },
        ],
      },
    ],
    foreignKeys: [
      { fromTable: "projects", fromColumn: "owner_id", toTable: "users", toColumn: "id" },
      { fromTable: "tasks", fromColumn: "project_id", toTable: "projects", toColumn: "id" },
    ],
    functions: [
      { name: "task_count_for_project", args: "p_project_id uuid", returns: "integer" },
    ],
    edgeFunctions: [
      {
        slug: "send-invite",
        name: "send-invite",
        status: "active",
        version: 3,
        url: "https://sampleref.supabase.co/functions/v1/send-invite",
      },
    ],
    buckets: [
      { name: "avatars", public: true },
      { name: "attachments", public: false },
    ],
    auth: { providers: ["email", "google", "github"] },
    warnings: [],
    fetchedAt: new Date().toISOString(),
  };
}
