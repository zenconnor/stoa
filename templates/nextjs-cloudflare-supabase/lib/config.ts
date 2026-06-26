// App config. `workerUrl` is the deployed Cloudflare Worker base URL, injected
// as an env var (e.g. by Cloudflare Pages). Stoa's code-flow engine resolves
// `config.workerUrl` -> NEXT_PUBLIC_API_URL -> the synced worker (see
// stoa.config.json).
export const config = {
  workerUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
};
