// API Worker — produces to and consumes the `jobs` queue (see wrangler.toml).
// Types come from @cloudflare/workers-types.

export interface Env {
  JOBS: Queue;
}

export default {
  // POST /process -> enqueue a job for the consumer below.
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/process") {
      await env.JOBS.send({ at: Date.now() });
      return Response.json({ queued: true });
    }
    return new Response("ok");
  },

  // Queue consumer.
  async queue(batch: MessageBatch, _env: Env): Promise<void> {
    for (const msg of batch.messages) {
      console.log("processing job", msg.body);
      msg.ack();
    }
  },
};
