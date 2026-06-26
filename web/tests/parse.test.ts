import { describe, expect, it } from "vitest";

import { parseBlueprint } from "@/lib/architecture/parse";

describe("parseBlueprint — declaration → graph", () => {
  it("parses typed nodes and -> edges from a stoa block", () => {
    const md = [
      "# Architecture",
      "```stoa",
      'frontend:web "Web App"',
      'web -> worker:api "API"',
      "api -> table:users",
      "```",
    ].join("\n");

    const { nodes, edges } = parseBlueprint(md);
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

    expect(byId.web.type).toBe("frontend");
    expect(byId.web.label).toBe("Web App");
    expect(byId.api.type).toBe("worker");
    expect(byId.users.type).toBe("table");

    expect(edges).toContainEqual({ from: "web", to: "api" });
    expect(edges).toContainEqual({ from: "api", to: "users" });
  });

  it("chains multiple -> into consecutive edges", () => {
    const { edges } = parseBlueprint("```stoa\nfrontend:x -> worker:y -> table:z\n```");
    expect(edges).toEqual([
      { from: "x", to: "y" },
      { from: "y", to: "z" },
    ]);
  });

  it("ignores comments and blank lines", () => {
    const { nodes } = parseBlueprint("```stoa\n# a comment\nfrontend:web\n\n```");
    expect(nodes.map((n) => n.id)).toEqual(["web"]);
  });

  it("yields an empty blueprint when there is no ```stoa block", () => {
    // A prose architecture doc (tables, ASCII flow diagrams, schema) must NOT be
    // scraped into nodes — that was the bug this hardening fixes.
    const prose = [
      "# Architecture",
      "## Request Flow",
      "```",
      "Browser (Next.js)",
      "    |",
      "    v",
      "Cloudflare Worker",
      "```",
      "Worker -> Supabase -> signed URL",
      "valuation_submissions",
      "PR develop -> main -> CI checks",
    ].join("\n");
    expect(parseBlueprint(prose)).toEqual({ nodes: [], edges: [] });
  });

  it("yields an empty blueprint for an empty string", () => {
    expect(parseBlueprint("")).toEqual({ nodes: [], edges: [] });
  });
});
