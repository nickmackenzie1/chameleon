# Chameleon

Self-hosted visual identity extraction service for Music and other local apps. Chameleon renders **public HTTPS** pages in an isolated Chromium process and returns **design tokens, not executable site CSS**.

## Architecture

- HTTP service runs in a local Podman container, listens on port 8789 internally, default bind to localhost on host.
- Playwright Chromium runs in the **same container**. It has no access to host files other than read/write `/data` cache.
- API queues one job at a time by default, with progress and cached results.
- Only public HTTPS hosts are allowed. URLs are validated before navigation, on every redirect, and on each browser subrequest. Requests to private/reserved address spaces are blocked. Public DNS resolution is checked on the server and browser URLs are filtered.
- Output contains extracted palette, typography, gradients, backgrounds, layout hints, og-image candidates, page title, and screenshot (via separate endpoint). No remote CSS or scripts are returned for injection.
- Optional local Ollama will be integrated after extraction and integration tests.

## Arcane / Podman

1. In Arcane, add a stack from `compose.yaml`, building from this GitHub repository. Or clone into `~/stacks/chameleon` and run `podman compose up -d --build`.
2. Set `CHAMELEON_API_TOKEN` to a long random value in an `.env` file (do not commit).
3. Keep the service exposed on `127.0.0.1:8789` only. If Music is in a **different container**, join them to a dedicated internal network and call `http://chameleon:8789` using the container DNS name; do **not** publish the API to the Internet.
4. Test: `curl -H "Authorization: Bearer $CHAMELEON_API_TOKEN" http://127.0.0.1:8789/health`.
5. Start a scan: `curl -X POST -H "Authorization: Bearer $CHAMELEON_API_TOKEN" -H "Content-Type: application/json" -d '{"url":"https://www.radiohead.com/"}' http://127.0.0.1:8789/v1/jobs`. Poll `/v1/jobs/<id>`.

**Not yet hooked into Music.** Do not grant this worker access to Podman socket, home directories, or host networking. Treat internet website content as untrusted. The allowed source is an explicit public website URL; official website discovery is a separate pending feature.

## API
- `GET /health`
- `POST /v1/jobs` with `{"url":"https://example.org/"}`
- `GET /v1/jobs/{id}` status and sanitized result
- `GET /v1/jobs/{id}/screenshot` screenshot if job succeeded

All `/v1/` endpoints require Bearer authentication.

## Status

Initial scaffold. Browser extraction and safety boundary are implemented but **not production security audited or live-tested**. DNS rebinding, Chromium vulnerabilities, network policy and container confinement require thorough security testing before use with arbitrary websites. Prefer an outbound internet-only firewall for strong network isolation.
