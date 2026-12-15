# Chameleon

**Chameleon** is a self-hosted visual-identity extractor for Music and other applications. It renders a public HTTPS website in Chromium, measures its actual computed CSS, captures a screenshot and (optionally) asks your **local Ollama** for a constrained design-token suggestion.

Remote CSS/JavaScript is **never injected into Music**. An artist identity must be approved in Music's **Discover → Identity Studio** before it can be used, and existing handcrafted identities take priority.

## What works

- Queued, authenticated HTTP API. A single Chromium job runs at a time.
- Computed colour, font, gradient and background analysis; social image candidates and page screenshot.
- Public HTTPS host validation and DNS-pinning CONNECT proxy, with WebSockets blocked.
- Read-only container, unprivileged user, no host paths other than a dedicated data volume.
- Job progress, 30-day result reuse, persistent job history and screenshots, bounded retention.
- Optional Ollama interpretation of **computed style facts only** using `qwen3:8b`; no HTML or page text enters the AI prompt.
- Same-origin Music integration: start a scan, preview a screenshot, adopt suggested tokens, approve/reset on Music's NAS.

Not implemented: official-site discovery, background auto-scanning of followed artists, advanced screenshot/vision analysis, album-era snapshots or production-level network/security audit.

## Install on your existing Bazzite / Arcane / Podman box

Run all commands with the **same Podman user** that Arcane uses for your Music stack.

### 1. Create a dedicated shared network

```sh
podman network create chameleon_music
```

If it already exists, keep it; no need to recreate.

### 2. Configure Chameleon

You can import the repository into Arcane as a build-based Compose stack or clone locally:

```sh
git clone https://github.com/nickmackenzie1/chameleon.git ~/stacks/chameleon
cd ~/stacks/chameleon
printf 'CHAMELEON_API_TOKEN=%s\n' "$(openssl rand -hex 32)" > .env
podman compose up -d --build
```

The Compose file uses an external `chameleon_music` network, so **create the network before starting**. It builds Playwright's official Chromium image, retains only `/data`, limits itself to 2 GB RAM and 2 CPUs, and publishes the host port **only on 127.0.0.1:8789**.

By default, Chameleon contacts Ollama on `http://host.containers.internal:11434` and uses `qwen3:8b`. Change `CHAMELEON_OLLAMA_URL` and `CHAMELEON_OLLAMA_MODEL` in the stack environment if required. If Ollama cannot be reached, extraction still completes without a suggested identity.

### 3. Connect the existing Music container

**Keep all existing Music networks and settings.** Add an additional external network to the Music service in its Arcane Compose configuration:

```yaml
services:
  music: # REPLACE WITH YOUR EXISTING SERVICE KEY
    environment:
      CHAMELEON_URL: http://chameleon:8789
      CHAMELEON_API_TOKEN: "${CHAMELEON_API_TOKEN}" # SAME TOKEN AS CHAMELEON
    networks:
      - default # KEEP your existing network(s), too
      - chameleon_music

networks:
  chameleon_music:
    external: true
```

This is an illustrative **merge**, not a replacement full stack. In Arcane, set the Music stack's `CHAMELEON_API_TOKEN` variable to the exact token generated in step 2. Never put it in Git, screenshots, or a public URL. If your existing Music stack doesn't use the `default` network, retain its actual network names instead. Both containers must be attached to `chameleon_music`.

Restart/redeploy the Music service after adding the environment variables and network. Chameleon never needs direct access to Music's files, database, or Ollama credentials.

### 4. Verify and scan

On the box:

```sh
cd ~/stacks/chameleon
set -a; . ./.env; set +a
curl -fsS http://127.0.0.1:8789/health
curl -fsS -H "Authorization: Bearer $CHAMELEON_API_TOKEN" \
  -H "Content-Type: application/json" -d '{"url":"https://www.radiohead.com/"}' \
  http://127.0.0.1:8789/v1/jobs
```

The POST response contains a job `id`. Poll `GET /v1/jobs/{id}` with the same Authorization header until the status is `succeeded` or `failed`. A successful job exposes the screenshot at `GET /v1/jobs/{id}/screenshot`.

Then open **Music → Discover → Identity Studio**, enter an artist name and official HTTPS website, select **Scan website with Chameleon**, review the screenshot/colours, optionally adopt the Ollama suggestion, and select **Approve identity on NAS**.

## API reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health` | Health and queue status |
| POST | `/v1/jobs` | Start or reuse an extraction job |
| GET | `/v1/jobs/{uuid}` | Progress/result or error |
| GET | `/v1/jobs/{uuid}/screenshot` | Saved screenshot |

The `/v1/` endpoints require `Authorization: Bearer <CHAMELEON_API_TOKEN>`.

## Security and operational limitations

Only submit public HTTPS artist sites. Chromium is running against **untrusted third-party content**. Chameleon blocks private targets at the URL and DNS layers and tunnels HTTPS through a DNS-pinning proxy. This is useful defense in depth, **not a substitute for host-level outbound firewall rules** that block LAN/loopback/metadata access from the worker. A browser exploit or unexpected bypass could still expose your LAN. For higher assurance, place Chameleon in a network with enforced internet-only outbound policies.

Do not mount the Podman socket or any media/home directories. Do not expose port 8789 publicly. Keep the Bearer token strong and private. Tests currently cover Node syntax, basic HTTP authentication, URL parsing, and selected guard rules; **a real Chromium extraction on your Bazzite box has not yet been verified**.
