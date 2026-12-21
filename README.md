# Folio

A quiet, self-hosted home for your books and the thoughts they leave behind.

Folio is a web-first reader with private user accounts for **DRM-free EPUB and PDF** files. Your books, reading positions, highlights, and notes live on your own server. It is licensed under AGPL-3.0-only.

![Folio library with optional public-domain excerpts](docs/library.png)

## What works today

- Upload multiple EPUBs and PDFs, with drag and drop and a 100 MiB per-file limit.
- Read paginated EPUBs and PDFs with selectable text, bookmarks, font/zoom controls, a dark theme, and saved reading positions. Focus/fullscreen mode gives the page more room, with reachable controls even while pinch-zoomed.
- Write on PDFs with a pressure-sensitive pen, translucent highlighter, stroke eraser, colors, thickness controls, and undo/redo. Ink saves automatically and scales with the page.
- Highlight passages in four colors, add and edit notes, jump back to passages, and export your notebook as Markdown.
- Organize books into collections, save favorites, update titles/authors, and track reading status.
- Search, sort, and switch between a cover grid and list. The interface adapts to phones and tablets.
- Extract EPUB metadata and raster covers. Books without a cover receive a generated typographic cover.
- User accounts with server-saved pen/highlighter widths, brush, color, finger drawing, reader appearance, text size/zoom, and library layout/sort. Settings follow each account across browsers and devices.
- Optional legacy library-password access and bearer-token API access. No cloud account, analytics, or runtime CDN dependencies.
- Add six optional, clearly labeled public-domain sample **excerpts**, not full books.

## Self-host with Docker

Versioned builds are available from [GitHub Releases](https://github.com/artourkin/folio/releases). Each release includes Linux amd64/arm64 images, Docker archives, checksums, a Compose file pinned to that version, and upgrade commands. PRs publish prereleases for testing; merging publishes the stable version. Images publish to `ghcr.io/artourkin/folio`; the `latest` tag follows stable releases only.

For a fresh installation, download a release's `compose.yaml` and `folio.env.example`, rename the latter to `.env`, set a long unique password, then run `docker compose up -d`. The Docker archives can be loaded with `docker load -i FILE.tar.gz` when registry access is unavailable. Keep the same installation directory and Compose project name when upgrading so the existing data volume is reused.

To build from source instead:

```sh
cp .env.example .env
# Edit .env and set a long, unique FOLIO_PASSWORD.
docker compose up -d --build
```

Open **http://localhost:8080**. The default Compose setup binds to loopback. Put an HTTPS reverse proxy in front of it for remote access, preserve the original `Host` header, and set `FOLIO_SECURE_COOKIE=true` when using HTTPS. Allow request bodies of at least 101 MiB at the proxy.

For access from other devices on your home network, follow the [homelab deployment guide](docs/HOMELAB.md). Compose host binding and port are configurable with `FOLIO_BIND_ADDR` and `FOLIO_PORT`; the defaults remain `127.0.0.1:8080`.

Existing checkouts can select a prebuilt version by setting `FOLIO_IMAGE` in `.env` to the exact image shown in its release notes, then running `docker compose pull folio` and `docker compose up -d --no-build folio`. Back up the data volume before upgrading; changing the image back does not undo database migrations. `curl http://localhost:8080/api/v1/health` reports the actual running version and source revision.

After the repository rename, use the new release's Compose file to select its image. Older pinned images keep their original references. Keep your installation directory and Compose project name so upgrades reuse the existing library volume.

The `folio-data` named volume contains the SQLite database and original books. The image runs as an unprivileged user with a read-only root filesystem. A fresh instance starts empty; choose the sample library from the empty state or library settings to explore.

To use a bind mount instead of a named volume, make the data directory writable by UID/GID `65532:65532`.

## Run from source

Requires **Go 1.24+**, **Node.js 24+**, and npm. SQLite is compiled into the Go binary; no database service or C toolchain is needed for a production build.

```sh
make build
./bin/folio
```

For hot frontend development, run these in separate terminals from the repository root:

```sh
go run ./cmd/folio
```

```sh
cd web
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to Go on `127.0.0.1:8080`. The production Go process serves the built frontend itself.

| Setting | Default | Meaning |
| --- | --- | --- |
| `FOLIO_ADDR` / `-addr` | `127.0.0.1:8080` | HTTP listen address |
| `FOLIO_DATA` / `-data` | `data` | SQLite database, covers, and book files |
| `FOLIO_WEB` / `-web` | `web/dist` | Built frontend directory |
| `FOLIO_PASSWORD` | empty | Library/setup password before creating the first owner account; empty permits trusted-network access until then |
| `FOLIO_API_TOKEN` | empty | Optional bearer token for scripts and future clients |
| `FOLIO_SECURE_COOKIE` | `false` | Require HTTPS for the session cookie |

Before accounts are enabled, `FOLIO_PASSWORD` protects the existing library and owner setup. Sign in with that password, then open **Library settings → Create owner account**. On installations without a configured password, owner setup is available directly from Library settings. The first account is an administrator; afterward, sign-in requires a username and account password even if `FOLIO_PASSWORD` is empty. Existing legacy cookies stop working once the first owner is created. Existing books, reading state, collections, notes, and ink move to the owner in the same transaction; new accounts start empty. On upgrade from a version with accounts but no library ownership, existing content is assigned once to the earliest administrator. This migration preserves original files and ink revisions and does not copy content into other accounts.

Administrators can add users, reset another user's password, and delete accounts in Library settings. Every user can change their own password. Each account owns its books, favorites, collections, reading positions, text annotations, handwriting, and preferences. Library endpoints enforce ownership for every account, including administrators. Deleting an account deletes its private library, original files, annotations, collections, preferences, and sessions. There is no public registration after owner setup.

Pen settings save automatically, including independent pen and highlighter thickness, the selected tool and color, and finger drawing. Reader theme, text size/page zoom, highlight color, library layout, and sort order are also saved on the server. Reopening a book or signing in on another device restores them. A failed save leaves an error and retry action visible. Switching accounts clears private views in other open tabs. Requests carry a profile guard so old tabs and pending writes cannot apply the previous user's changes to the new account.

Account passwords use salted PBKDF2-HMAC-SHA256 with 600,000 iterations. Account sessions use random tokens stored only as hashes in SQLite. Sign-out revokes the current account session; password changes/resets revoke the user's previous sessions. The legacy shared-password mode retains its signed-cookie behavior until accounts are enabled. `FOLIO_API_TOKEN` remains a deployment credential; with accounts enabled it is bound to the original owner account, uses that account's library/preferences, and obeys the same ownership checks. It never gains access to another user's library and stops working if the original owner is deleted. Use HTTPS outside your trusted network.

For owner password recovery on the Docker host, read a new password without echoing it or putting it in shell history, then pass it through stdin (replace `owner` with the username):

```sh
read -r -s -p 'New account password: ' folio_account_password
printf '\n'
printf '%s' "$folio_account_password" | docker compose exec -T folio /app/folio -reset-password owner
unset folio_account_password
```

For source installations, use `./bin/folio -data /path/to/data -reset-password owner` with the new password on stdin. The command exits after resetting the password and revoking existing sessions. It can run while the server is running; no container restart is needed.

## Architecture

```text
React + TypeScript web app
  ├── EPUB.js: reflowable EPUBs and CFI highlights
  ├── PDF.js: page rendering and selectable text
  └── /api/v1 JSON + multipart + HTTP range requests
        └── Go net/http server
              ├── SQLite (WAL): accounts, sessions, preferences, metadata, progress, annotations
              └── filesystem: original books and extracted covers
```

Go keeps deployment small and makes the backend usable by future native clients. TypeScript fits browser reading engines and gives the frontend typed data models. SQLite suits a personal, self-hosted library without an external database. PDF highlights use normalized page rectangles; EPUB highlights use CFIs, so they can be rendered by another client. APIs and storage are separate from presentation.

See [API documentation](docs/API.md) for requests and annotation formats, and [contributing](CONTRIBUTING.md) for development checks.

## Handwriting on PDFs

<img src="docs/mobile-reader.png" width="360" alt="Compact phone PDF reader with the floating pen dock" />

On phones, the reader uses one compact dock instead of a fixed header, footer, and separate pen bar. It sits along the bottom in portrait and in a 54-pixel side gutter in landscape, keeping the full reading height available. Tap the pen icon to write. The dock tucks away as soon as a stroke begins; tap the floating tool icon to bring it back. Idle reading controls also tuck away, including while zoomed. Keyboard-focused controls remain available.

<img src="docs/mobile-landscape-reader.png" width="860" alt="Landscape reader with a compact pen palette beside a narrow side rail" />

**Pen options** opens a small palette for pen/highlighter/eraser, color, and thickness. Its **More pen settings** button reveals finger drawing and undo/redo. The dock keeps undo and, when there is room, the eraser directly available. Very short or narrow layouts move secondary actions into the menus rather than reducing touch targets below 44 pixels. Settings still save automatically per account. Choose the checkmark in **Reader options** to finish writing and return to text selection. `Ctrl/Cmd Z`, `Ctrl/Cmd Shift Z`, and `Ctrl Y` work while writing; histories are per page for the current reading session.

The dock's **More** button contains Back to library, pages/contents, notes, bookmarks, text size/page zoom, appearance, fullscreen, and **Hide controls**. On larger desktop windows the header and footer remain available. **Fullscreen** hides browser chrome where supported and falls back to in-page focus mode when declined. Escape or the browser's fullscreen exit restores the normal reader.

During browser pinch zoom, the dock, menus, and floating reveal button follow the visible viewport at a constant touch size. Reveal the controls and use the arrows to turn pages without zooming out. PDF turns and page-number jumps preserve both magnification and the visible position on the page; a smaller page clamps scrolling to its bounds. Chromium disables browser pinch zoom in native fullscreen; use **Page zoom** in More there. Page turns are blocked during an active pen stroke. Save failures and recovery actions remain visible even when the dock is tucked away.

To cite a PDF passage in reading mode, put the stylus on the first word and drag across the text in either direction. Lift the pen to review the quote, choose a highlight color, or add a note. This requires selectable text in the PDF.

A quick horizontal finger swipe turns PDF pages: left for next, right for previous. This also works while writing with a pen, so you can leave the controls tucked away. Slower drags pan the page, and vertical drags scroll. Pinches, cancelled touches, and palm touches during or shortly after a pen stroke do not turn pages. Leave **Finger drawing** off for finger navigation while writing; turning it on makes finger strokes draw instead.

Phone PDFs use a 2048-pixel-wide raster baseline where the page's shape permits it. The renderer responds to device pixel density and refreshes after browser pinch zoom, with a 16-megapixel/8192-pixel-side canvas limit to bound memory. Resolution-only refreshes retain the visible bitmap until its replacement is ready and preserve text selection and vector ink. This improves rendering detail; it does not add information to a low-resolution image embedded in an original PDF.

Pens and mice can draw immediately. Fingers drag the document to scroll; enable **Finger drawing** in pen options to sketch with touch. Touches during an active pen stroke and shortly afterward are ignored to reduce accidental palm marks. On iPad, identified stylus touch samples supplement pointer input, and drawing gestures and Pencil button taps cancel native handwriting recognition. Text fields retain native input behavior. The pressure curve is the same across devices.

Initial handwriting has been user-tested on a stylus-enabled Android phone. Synthetic Pencil event sequences are tested in Chromium and WebKit; focus/fullscreen and zoomed navigation are covered by Chromium phone emulation. These checks cannot reproduce iPadOS Scribble or physical Pencil hardware. Pressure, palm rejection, latency, and browser/device combinations still need device testing.

Writes are serialized per page, including when you turn pages while a save is in flight. Failed saves leave strokes visible and offer retry and a JSON recovery copy. A stale tab is stopped with a revision-conflict message instead of overwriting newer ink; download its recovery copy before reloading the saved page. Leaving the reader waits for pending saves, and closing/reloading the tab warns about unsaved changes. Keep the tab open until a save succeeds or you have downloaded a copy.

This first version stores editable ink in SQLite and leaves the original PDF unchanged. **Download book** still downloads the original; embedding ink into an exported PDF is a later feature. Markdown notebook exports contain text notes/highlights, not handwriting. A recovery JSON includes page number and vector strokes for the ink API, not a rendered PDF. Backups of the data directory include handwriting.

## Backups

Stop Folio before copying the **entire data directory or Docker volume**, then restart it. Include `folio.db`, any `folio.db-wal`/`folio.db-shm` files, and `books/`. Restore them together with the same filesystem ownership. Do not copy only the database while the application is running. Markdown notebook export complements a backup; it does not include book files or annotation coordinates.

## Current scope

This is an initial working release, not a complete Apple Books replacement. It has private per-user libraries, online reading, and EPUB/PDF support. It does not yet include library sharing, offline/PWA storage, full-text search, OPDS/Calibre integration, OCR, audiobooks, DRM removal, MOBI/AZW support, or native clients. Scanned PDFs without a text layer can be read and bookmarked but cannot have text highlights. Password-encrypted PDFs are not currently supported. Original PDFs and EPUBs are unchanged; annotations are stored separately, not embedded into exported books.

Next priorities are accessibility and cross-browser hardening, larger-library indexing and pagination, offline caching, multi-user libraries and scoped tokens, then native clients using the same API. The current API is versioned but may evolve before a stable 1.0 release.

## License and attribution

[AGPL-3.0-only](LICENSE). See [THIRD_PARTY.md](THIRD_PARTY.md) for reading engines, fonts, sample text, and license information. Folio is independent and is not affiliated with Apple.
