# The free minutes server

This small server lets a tester use Kindprep with a code and no keys. It adds our keys, passes everything on to Claude and Deepgram, and counts the cost. It never saves words, sound or pictures.

**It is on** from version 1.0.30. The address is in `src/main/free-config.json`. Without one, the app hides everything about free minutes. When you put a new server version online, keep its three secrets.

## Limits

- Each code works once and has its own limit.
- `CAP_DAY` and `CAP_MONTH` in `wrangler.jsonc` are dollars for everyone together.
- The last safety net is prepaid AI credit with auto-refill **off**.
- A call that already started may go a little past the end, so it does not stop in the middle.

## Turning it on

1. Make a Cloudflare account. The free plan is enough for a few testers, about 9 hours of calls a day. Each question and each line of sound runs in its own `Work` object, because a plain server on the free plan gets only 10 ms of computer time and would cut off a call.
2. Make one new Claude key and one new Deepgram key only for this. Use prepaid credit and turn auto-refill off.
3. In this folder, run `npx wrangler deploy`.
4. Run `npx wrangler secret put ANTHROPIC_KEY`, then the same for `DEEPGRAM_KEY` and `ADMIN_KEY` (a random password of 24 letters or more).
5. Test it with real calls. Then put its address in `src/main/free-config.json` and release the app.

## Owner tools

Send `Authorization: Bearer ADMIN_KEY` with each one.

| Request | What it does |
|---|---|
| `POST /admin/codes` with `{"people":5,"dollars":1.1,"days":60}` | Makes 5 codes |
| `GET /admin/summary` | Shows money spent and codes left |
| `POST /admin/off` | No new use. Calls that are going on may finish |
| `POST /admin/stop` | Stops everything now |
| `POST /admin/on` | Turns it back on |

## Tests

From a folder with `miniflare@4`, `ws` and `@anthropic-ai/sdk` installed, run `node path/to/server/test.mjs`. Everything behind it is pretend, so it costs nothing. `MF=that/folder test/e2e/run.sh free.js` tests the app with it.
