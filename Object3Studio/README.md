# Object3 Studio

A polished React control room for the **Object3** stack: browser-side AWS Signature V4 for the storage server (`ObjectStoreDB`, port 8080) and HMAC-signed calls to the control plane (`AdminAPI`, port 8081).

> The front-end only consumes the existing HTTP APIs. Neither backend is modified.

![Object3 Studio](public/logo.png)

## Highlights

- **Browser-side SigV4** — every `PUT`, `GET`, `HEAD` and `DELETE` is signed with WebCrypto before it leaves the tab.
- **Multipart uploads** — files over 16 MB are split into 8 MB parts with per-part progress in the transfer tray, then completed or aborted on the server.
- **Signed previews & downloads** — text, images, audio, video and PDFs stream from the storage engine into the browser.
- **Control plane** — create accounts, inspect authorization patterns, grant/revoke `read` / `write` / `delete` / `admin`, rotate secrets and delete users through AdminAPI.
- **Local-first catalog** — because ObjectStoreDB exposes no list endpoint, buckets and object versions are tracked in `localStorage`. Existing objects can be relinked with a signed `HEAD` request.
- **Dark aurora / glass design system** — Sora + Inter + JetBrains Mono, indigo-violet-cyan gradients, responsive down to 390 px.

## Requirements

- Node.js 20+
- `ObjectStoreDB` running on `http://localhost:8080`
- `AdminAPI` running on `http://localhost:8081`
- The default operator account: `admin` / `admin-secret` (created by AdminAPI on first run)

## Run

```bash
cd Object3Studio
npm install
npm run dev
```

Open `http://localhost:5173`.

For a production build:

```bash
cd Object3Studio
npm run build
npm run preview   # http://localhost:4173
```

Both the dev and preview servers proxy `/s3` → `:8080` and `/admin` → `:8081`, so there are no CORS issues.

## Ports and processes

| Port | Service | Started by |
| --- | --- | --- |
| 8080 | ObjectStoreDB | `mvn spring-boot:run` |
| 8081 | AdminAPI | `mvn spring-boot:run` |
| 5173 | Vite dev server | `npm run dev` |
| 4173 | Vite preview server | `npm run preview` |

Stop a foreground service with `Ctrl+C` in its terminal. On Windows, if a port is still occupied (for example after a crashed or backgrounded process), find and stop the owning process:

```powershell
# Show what is listening on the app ports
foreach ($port in 8080, 8081, 5173, 4173) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object LocalPort, OwningProcess
}

# Stop a process by its PID
Stop-Process -Id <PID> -Force
```

The frontend can start without the backends, but sign-in and storage operations will fail until `8080` and `8081` are reachable.

To run a server in the background instead of blocking the terminal:

```powershell
Start-Process -FilePath "npm" -ArgumentList "run", "dev" -WorkingDirectory "D:\projects\Object3\Object3Studio"
Start-Process -FilePath "npm" -ArgumentList "run", "preview" -WorkingDirectory "D:\projects\Object3\Object3Studio"
```

## Configuration

Copy `.env.example` to `.env` if your services live elsewhere:

```dotenv
S3_TARGET=http://localhost:8080
ADMIN_TARGET=http://localhost:8081
VITE_S3_PROXY=/s3
VITE_ADMIN_PROXY=/admin
VITE_S3_SIGN_HOST=localhost:8080
VITE_S3_REGION=us-east-1
VITE_S3_ENDPOINT=http://localhost:8080
VITE_ADMIN_ENDPOINT=http://localhost:8081
```

`VITE_S3_SIGN_HOST` must match the `Host` header ObjectStoreDB receives. The Vite proxy sets it to the proxy target (`localhost:8080`), so keep the two in sync when changing `S3_TARGET`.

## Signing

### Storage (AWS Signature V4)

Canonical request layout matches `SignatureUtils` in ObjectStoreDB:

- signed headers: `host;x-amz-content-sha256;x-amz-date`
- URI normalized to a single leading slash
- query parameters sorted by name then value
- `UNSIGNED-PAYLOAD` for uploads, SHA-256 of the empty string where relevant
- `x-amz-date` in `yyyyMMdd'T'HHmmss'Z'`

### Control plane (AdminAPI HMAC)

`Authorization: <accessKey>,<timestampSeconds>,<hexHmacSha256(method + ":" + timestamp)>`

The clock is synchronised from the `Date` response header, not the `generateHmac` JSON payload: the helper currently emits a millisecond timestamp while the server filter expects seconds.

## Known backend behaviours handled by the UI

- There is **no bucket or object listing API**. The catalog is browser-local; use **Import existing** to attach a known key/version.
- A missing object often returns `500 InternalError` with an S3 XML body; the optimistic probe treats it as reachable credentials.
- A bad signature returns `403 SignatureDoesNotMatch`; a missing permission returns `403 AccessDenied`.
- For multipart uploads, ObjectStoreDB records the completion XML size instead of the object size. Studio re-checks imports with a one-byte `Range` request and reads the true length from `Content-Range`.
- Account creation needs an operator with `admin` on `*`; the login page uses the default admin credentials and every provisioned account receives the chosen pattern/permissions immediately.

## Project layout

```
src/
  components/     shell, modals, forms, previews, service status, transfer tray
  context/        auth, catalog, transfers, toasts
  hooks/          signed object actions (download/delete)
  lib/            crypto, SigV4, AdminAPI client, uploader, storage, formatting
  pages/          Overview, Objects, Buckets, Access, Activity, Settings, Login
  styles/         global.css design system
```

## Security notes

- Access/secret keys stay in this browser: `localStorage` when “Remember this device” is on, otherwise `sessionStorage`. Operator credentials live only in `sessionStorage`.
- Object3 Studio is intended for trusted, local/self-hosted use. Clear site data to remove all sessions and the local catalog.
- Secrets are never sent to a third party; all requests go directly to the two local services through the Vite proxy.
