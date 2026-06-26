# Architecture

The intended design for this app. Stoa verifies each node and flow against the
code, your Cloudflare account, and your Supabase project, and lights them up
green (built) / red (drift) / gray (unverified).

```stoa
frontend:web "Web Frontend"
auth:auth "Supabase Auth"

web -> worker:api "API Worker"
web -> table:items "Items"
web -> auth

worker:api -> queue:jobs "Jobs Queue"
queue:jobs -> worker:api
worker:api -> table:items
```
