# Twiggy Genie

Order food from any AI assistant over MCP — or chat directly with **Genie**, Twiggy's streaming food-ordering agent across 6 Indian cities (120 restaurants, 3,000 dishes).

Built with React 19, Tailwind CSS v4, Express, TypeScript, the official `@modelcontextprotocol/sdk` (Streamable HTTP), and server-side `@google/genai` (`gemini-helium`).

---

## Feature Status

| Requirement | Status | Notes |
|---|---|---|
| **M1** Auth & profile | Done | Sign up / log in with `scrypt` hashed passwords, hashed bearer sessions, address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, budget. Per-user cart & order isolation. |
| **M2** Commerce API | Done | Search with city, cuisine, veg/jain, price, rating, and distance-based ETA (`prep_minutes + travel`). Closed restaurants cannot take orders. Order lifecycle `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` with auto-simulator and manual Advance button. |
| **M3** Remote MCP server (`/mcp`) | Done | Official `@modelcontextprotocol/sdk` Streamable HTTP transport authenticated with per-user Bearer token. Exposes all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus `update_cart_item` and `clear_cart` helpers. |
| **M4** Genie web agent | Done | Calls the exact same `/mcp` HTTP endpoint via `StreamableHTTPClientTransport`. Multi-turn edits, one clarifying question when ambiguous, always previews and waits for `"yes"` before placing. |
| **M5** Code-enforced guardrails | Done | Deterministic checks in `server/guardrails.ts` and `server/commerce.ts`: allergen & diet blocking, closed-restaurant blocking, single-use `confirmation_id` bound to a SHA-256 cart hash, second confirmation above `₹2,000`, saved profile address enforcement, and prompt-injection sanitization of restaurant descriptions. |
| **M6** Evals script | Done | `evals/run_evals.ts` (`npm run eval`) executes 25+ intents end-to-end against `/api/eval/token` + `/api/chat` + `/mcp`, saving `evals/results.json` (displayed live inside the **MCP & Evals** tab). |
| **G1** Streaming replies + tool trace | Done | SSE streaming chat with collapsible MCP tool arguments/results and timing. |
| **G2** Preference memory | Done | Tracks past delivered orders and surfaces "Your usuals" to both Genie and the UI. |
| **G3** Live order tracking in chat | Done | Server-Sent Events (`/api/events/stream`) push real-time status transitions directly into the Genie conversation and Orders tab. |
| **Bonus** Voice, Hinglish, Group orders, Time-of-day | Done | Browser speech-to-text input + optional TTS readout, native Hinglish prompting, shareable group order links (`?group=GRP-XXXX`), and IST time-of-day meal suggestions. |

---

## Local Setup

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm run dev
```

Build & start for production:

```bash
npm run build
npm start
```

Run unit & guardrail tests:

```bash
npx tsx --test tests/guardrails.test.ts
```

Run end-to-end evals (with the server running on port 3000):

```bash
npm run eval -- --limit 25
```

---

## Environment Variables (`.env.example`)

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Required server-side API key for `@google/genai` (`gemini-helium`). |
| `APP_URL` | Hosted public URL used for self-referential links. |
| `PORT` | Optional HTTP port (defaults to `3000`). |

No secrets are exposed to browser code.

---

## Demo Test Logins

| Name | Email | Password | Profile |
|---|---|---|---|
| Aarav Sharma | `aarav@twiggy.demo` | `TwiggyDemo123!` | Bengaluru · `veg` · blocked: `peanut` · budget `₹500` (with past orders for G2) |
| Meera Iyer | `meera@twiggy.demo` | `TwiggyDemo123!` | Mumbai · `jain` · blocked: `dairy` · budget `₹400` |

---

## Automated Test Contract (`POST /api/eval/token` & `/mcp`)

Create a fresh isolated user and receive a bearer token usable against `/mcp` and `/api/*`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{
  "token": "tw_...",
  "user": { "id": "U0003", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```

### Connect from Claude Desktop / Cursor / MCP Inspector

Use **Streamable HTTP** transport pointing to `<YOUR_LIVE_URL>/mcp`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://your-live-url/mcp",
      "headers": {
        "Authorization": "Bearer tw_..."
      }
    }
  }
}
```

Or run MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
```

---

## AI Usage Log

- **Development**: Built with an AI coding assistant for scaffolding Express routes, React components, MCP schemas, and documentation; every guardrail rule (`server/guardrails.ts`, `server/commerce.ts`) and confirmation flow was reviewed and verified with automated tests.
- **Runtime**: Uses `@google/genai` (`gemini-helium`) server-side inside `server/agent.ts` with `thinking_level: "low"` and stateless step replay (`store: false`).
