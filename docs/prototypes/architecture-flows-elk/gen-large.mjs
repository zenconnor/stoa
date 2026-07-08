// Generate a large (~65-node) synthetic flow-document to stress-test the elk
// auto-layout. NO x/y coordinates — elk computes the whole layout. Zones are
// declared in trust order (left→right); components carry only `zone`.
import { writeFileSync } from "node:fs";

const zones = [
  { id: "client", label: "CLIENTS / BROWSER" },
  { id: "edge", label: "EDGE" },
  { id: "services", label: "SERVICES" },
  { id: "data", label: "DATA (POSTGRES)" },
  { id: "infra", label: "CACHE / QUEUES / INDEX" },
  { id: "external", label: "EXTERNAL SERVICES" },
];

// component id -> [label, sub, zone]
const C = {
  web: ["Web App", "next.js spa", "client"],
  mobile: ["Mobile App", "react-native", "client"],
  admin: ["Admin Console", "internal ui", "client"],
  partner: ["Partner Portal", "b2b ui", "client"],

  gateway: ["API Gateway", "kong · authz", "edge"],
  cdn: ["CDN", "static + media", "edge"],
  lb: ["Load Balancer", "l7 · tls", "edge"],

  auth: ["auth-svc", "sessions + jwt", "services"],
  users: ["user-svc", "profiles", "services"],
  orders: ["order-svc", "order lifecycle", "services"],
  catalog: ["catalog-svc", "products", "services"],
  payments: ["payment-svc", "charges", "services"],
  inventory: ["inventory-svc", "stock", "services"],
  notify: ["notify-svc", "email/sms", "services"],
  search: ["search-svc", "query api", "services"],
  media: ["media-svc", "uploads", "services"],
  analytics: ["analytics-svc", "events", "services"],
  billing: ["billing-svc", "invoices", "services"],
  shipping: ["shipping-svc", "labels", "services"],
  reviews: ["review-svc", "ratings", "services"],
  recs: ["reco-svc", "recommend", "services"],
  fraud: ["fraud-svc", "risk score", "services"],

  t_users: ["users", "table", "data"],
  t_sessions: ["sessions", "table", "data"],
  t_profiles: ["profiles", "table", "data"],
  t_orders: ["orders", "table", "data"],
  t_order_items: ["order_items", "table", "data"],
  t_products: ["products", "table", "data"],
  t_variants: ["product_variants", "table", "data"],
  t_categories: ["categories", "table", "data"],
  t_inventory: ["inventory", "table", "data"],
  t_warehouses: ["warehouses", "table", "data"],
  t_payments: ["payments", "table", "data"],
  t_invoices: ["invoices", "table", "data"],
  t_shipments: ["shipments", "table", "data"],
  t_addresses: ["addresses", "table", "data"],
  t_refunds: ["refunds", "table", "data"],
  t_carts: ["carts", "table", "data"],
  t_cart_items: ["cart_items", "table", "data"],
  t_wishlists: ["wishlists", "table", "data"],
  t_reviews: ["reviews", "table", "data"],
  t_coupons: ["coupons", "table", "data"],
  t_promotions: ["promotions", "table", "data"],
  t_ledger: ["ledger", "table", "data"],
  t_audit: ["audit_log", "table", "data"],
  t_apikeys: ["api_keys", "table", "data"],
  t_webhooks: ["webhooks_out", "table", "data"],
  t_notif_log: ["notifications_log", "table", "data"],

  redis: ["redis", "cache", "infra"],
  orderq: ["order-queue", "sqs", "infra"],
  eventbus: ["event-bus", "kafka", "infra"],
  searchidx: ["search-index", "opensearch", "infra"],
  blob: ["blob-store", "object store", "infra"],
  dlq: ["dead-letter-q", "sqs dlq", "infra"],

  stripe: ["Stripe", "api.stripe.com", "external"],
  sendgrid: ["SendGrid", "email api", "external"],
  twilio: ["Twilio", "sms api", "external"],
  s3: ["AWS S3", "media bucket", "external"],
  algolia: ["Algolia", "search saas", "external"],
  ses: ["AWS SES", "email", "external"],
  fedex: ["FedEx", "rates api", "external"],
  segment: ["Segment", "cdp", "external"],
  sentry: ["Sentry", "errors", "external"],
};

const CODE = {
  HTTPS: (a, b) => `await fetch('${b}', { headers: { authorization: bearer } })`,
  AUTH: (a, b) => `const user = await ${b}.verify(token) // 401 if invalid`,
  SQL: (a, b) => `SELECT * FROM ${(C[b] || ["?"])[0]} WHERE id = $1`,
  QUEUE: (a, b) => `await ${b}.send({ type, payload })`,
  STORAGE: (a, b) => `await ${b}.put(key, bytes)`,
  AI: (a, b) => `await ${b}.rank(features)`,
  WEBHOOK: (a, b) => `verifySignature(req); // ${a} -> ${b}`,
  INTERNAL: (a, b) => `// in-process work in ${(C[a] || ["?"])[0]}`,
};
const VERB = {
  HTTPS: "calls", AUTH: "verifies with", SQL: "reads/writes", QUEUE: "enqueues to",
  STORAGE: "stores in", AI: "scores via", WEBHOOK: "receives from", INTERNAL: "computes in",
};

let stepSeq = 0;
function S(from, to, kind, title) {
  stepSeq++;
  const a = (C[from] || [from])[0], b = (C[to] || [to])[0];
  return {
    from, to, kind, title,
    body: `${title}. ${a} ${VERB[kind]} ${b}. (synthetic step for the layout stress-test — bodies are generated, not traced.)`,
    code: (CODE[kind] || CODE.HTTPS)(from, to),
    sources: [`services/${from}.ts`, `services/${to}.ts`].slice(0, kind === "SQL" ? 1 : 2),
  };
}

const flows = [
  { id: "sign-in", section: "Account", title: "Sign in", blurb: "Browser authenticates and loads the profile.",
    steps: [S("web","gateway","HTTPS","POST /login"), S("gateway","auth","HTTPS","route to auth-svc"),
      S("auth","t_users","SQL","look up user"), S("auth","t_sessions","SQL","create session"),
      S("auth","redis","STORAGE","cache session"), S("auth","web","AUTH","return JWT")] },
  { id: "sign-up", section: "Account", title: "Register a new user", blurb: "Create account + welcome email.",
    steps: [S("web","gateway","HTTPS","POST /signup"), S("gateway","users","HTTPS","route to user-svc"),
      S("users","t_users","SQL","insert user"), S("users","t_profiles","SQL","insert profile"),
      S("users","eventbus","QUEUE","emit user.created"), S("eventbus","notify","QUEUE","consume"),
      S("notify","sendgrid","HTTPS","send welcome"), S("notify","t_notif_log","SQL","log send")] },
  { id: "browse", section: "Shopping", title: "Browse catalog", blurb: "Category + product listing, cache-first.",
    steps: [S("web","cdn","HTTPS","GET page shell"), S("web","gateway","HTTPS","GET /products"),
      S("gateway","catalog","HTTPS","route"), S("catalog","redis","STORAGE","cache read"),
      S("catalog","t_products","SQL","load products"), S("catalog","t_categories","SQL","load categories"),
      S("catalog","t_variants","SQL","load variants")] },
  { id: "search", section: "Shopping", title: "Search products", blurb: "Full-text search via the index.",
    steps: [S("web","gateway","HTTPS","GET /search?q"), S("gateway","search","HTTPS","route"),
      S("search","searchidx","HTTPS","query index"), S("search","algolia","HTTPS","fallback saas"),
      S("search","t_search_queries","SQL","log query"), S("search","analytics","QUEUE","emit search")] },
  { id: "add-cart", section: "Shopping", title: "Add to cart", blurb: "Mutate the cart, check stock.",
    steps: [S("web","gateway","HTTPS","POST /cart"), S("gateway","orders","HTTPS","route"),
      S("orders","t_carts","SQL","upsert cart"), S("orders","t_cart_items","SQL","insert item"),
      S("orders","inventory","HTTPS","check stock"), S("inventory","t_inventory","SQL","read stock")] },
  { id: "checkout", section: "Shopping", title: "Checkout & pay", blurb: "Place the order and charge the card.",
    steps: [S("web","gateway","HTTPS","POST /checkout"), S("gateway","orders","HTTPS","route"),
      S("orders","fraud","AI","risk score"), S("fraud","t_ledger","SQL","record score"),
      S("orders","t_orders","SQL","insert order"), S("orders","t_order_items","SQL","insert items"),
      S("orders","payments","HTTPS","charge"), S("payments","stripe","HTTPS","create charge"),
      S("payments","t_payments","SQL","record payment"), S("orders","orderq","QUEUE","enqueue fulfilment")] },
  { id: "pay-webhook", section: "Payments", title: "Stripe payment webhook", blurb: "Async confirmation flips the order paid.",
    steps: [S("stripe","gateway","WEBHOOK","POST /webhooks/stripe"), S("gateway","payments","HTTPS","route"),
      S("payments","payments","INTERNAL","verify signature"), S("payments","t_payments","SQL","mark paid"),
      S("payments","billing","HTTPS","raise invoice"), S("billing","t_invoices","SQL","insert invoice"),
      S("payments","eventbus","QUEUE","emit payment.succeeded")] },
  { id: "fulfil", section: "Fulfilment", title: "Fulfil an order", blurb: "Queue consumer reserves stock + ships.",
    steps: [S("orderq","orders","QUEUE","dequeue"), S("orders","inventory","HTTPS","reserve"),
      S("inventory","t_inventory","SQL","decrement"), S("inventory","t_warehouses","SQL","pick warehouse"),
      S("orders","shipping","HTTPS","create label"), S("shipping","fedex","HTTPS","rate + label"),
      S("shipping","t_shipments","SQL","insert shipment"), S("shipping","dlq","QUEUE","on failure")] },
  { id: "notify-ship", section: "Fulfilment", title: "Shipment notification", blurb: "Tell the customer it shipped.",
    steps: [S("shipping","eventbus","QUEUE","emit shipped"), S("eventbus","notify","QUEUE","consume"),
      S("notify","users","HTTPS","get contact"), S("users","t_profiles","SQL","read profile"),
      S("notify","twilio","HTTPS","send sms"), S("notify","ses","HTTPS","send email"),
      S("notify","t_notif_log","SQL","log")] },
  { id: "refund", section: "Payments", title: "Refund an order", blurb: "Admin issues a refund.",
    steps: [S("admin","gateway","HTTPS","POST /refunds"), S("gateway","payments","HTTPS","route"),
      S("payments","stripe","HTTPS","create refund"), S("payments","t_refunds","SQL","insert refund"),
      S("payments","t_ledger","SQL","ledger entry"), S("payments","eventbus","QUEUE","emit refunded")] },
  { id: "review", section: "Engagement", title: "Post a review", blurb: "Customer reviews a purchased product.",
    steps: [S("mobile","gateway","HTTPS","POST /reviews"), S("gateway","reviews","HTTPS","route"),
      S("reviews","t_reviews","SQL","insert review"), S("reviews","media","HTTPS","attach photos"),
      S("media","s3","STORAGE","upload"), S("media","blob","STORAGE","cache"),
      S("reviews","recs","QUEUE","signal")] },
  { id: "recommend", section: "Engagement", title: "Recommendations", blurb: "Personalised product recs.",
    steps: [S("web","gateway","HTTPS","GET /recs"), S("gateway","recs","HTTPS","route"),
      S("recs","redis","STORAGE","cached recs"), S("recs","t_reviews","SQL","signals"),
      S("recs","t_orders","SQL","history"), S("recs","web","AI","ranked list")] },
  { id: "admin-audit", section: "Ops", title: "Admin audit view", blurb: "Compliance reads the audit trail.",
    steps: [S("admin","gateway","HTTPS","GET /audit"), S("gateway","analytics","HTTPS","route"),
      S("analytics","t_audit","SQL","read audit"), S("analytics","segment","HTTPS","forward"),
      S("analytics","sentry","HTTPS","tag errors")] },
  { id: "partner-sync", section: "Ops", title: "Partner catalog sync", blurb: "B2B partner pushes inventory.",
    steps: [S("partner","lb","HTTPS","POST /sync"), S("lb","gateway","HTTPS","route"),
      S("gateway","t_apikeys","SQL","verify api key"), S("gateway","catalog","HTTPS","route"),
      S("catalog","t_products","SQL","upsert"), S("catalog","t_variants","SQL","upsert variants"),
      S("catalog","searchidx","HTTPS","reindex"), S("catalog","webhooks_out_emit","QUEUE","notify partners")] },
];

// A couple of steps reference ids that aren't in C (intentional: e.g. a table the
// generator names inline). Map them or drop — here we add the missing ones.
C.t_search_queries = ["search_queries", "table", "data"];
C.webhooks_out_emit = ["webhooks-emitter", "outbox worker", "services"];

const components = Object.entries(C).map(([id, [label, sub, zone]]) => ({ id, label, sub, zone }));

const doc = {
  app: "ShopStack (large sample)",
  subtitle: "~65 components · auto-laid-out by ELK · no hand-coordinates",
  generated: "Synthetic reference app for stress-testing auto-layout. Not a real codebase; component and flow bodies are generated.",
  zones,
  components,
  flows,
};

writeFileSync(new URL("./large-flows.json", import.meta.url), JSON.stringify(doc, null, 2));
console.log(`large-flows.json written: ${components.length} components, ${zones.length} zones, ${flows.length} flows, ${stepSeq} steps`);
