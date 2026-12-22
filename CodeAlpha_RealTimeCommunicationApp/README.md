# Relay — Real-Time Team Communication

**CodeAlpha Full Stack Development Internship · Task 4**

Relay is an original browser-based collaboration app. It supports authenticated private meeting rooms, multi-user video and audio, screen sharing, direct peer-to-peer file transfer, synchronized whiteboards and persistent encrypted chat.

## Features

- Account registration and login; HTTP-only JWT cookie; bcrypt password hashing.
- Create private meeting rooms and join using randomly generated invite codes.
- Multi-user audio/video with a WebRTC peer-to-peer mesh (maximum six connected sockets per meeting).
- Camera and microphone start disabled; media and screen sharing require explicit device permission.
- Live screen sharing with video-track replacement.
- Encrypted WebRTC DataChannels for file transfer directly between connected peers (maximum 10 MB per file).
- Collaborative pointer/touch whiteboard, pen colours, thickness and clear action.
- Persistent chat, encrypted at rest with authenticated AES-256-GCM and a random IV per message.
- Participant list, elapsed meeting time, invite copying, responsive interface.
- Prisma + PostgreSQL, Socket.IO signaling, validation and membership checks.
- Integration tests and automated GitHub Actions build and test workflow.

## Architecture

```
React clients  ── HTTPS / WSS ── Express + Socket.IO ── Prisma ── PostgreSQL
     │                              │
     └──────── encrypted WebRTC media & DataChannel ────── other peers
                                    │
                       STUN / optional TURN relay
```

Socket.IO carries room presence, SDP/ICE signaling, chat messages and whiteboard strokes. Only joined members can send events to that room. Media and files travel via WebRTC; the server does not store the files or record the calls. Chat is encrypted before database storage, and decrypted by the server for authorised room members. Chat is **not end-to-end encrypted**. Whiteboard strokes are ephemeral in-memory state; they are lost when the last participant leaves or the process restarts.

## Local development

Requirements: Node.js 22 LTS (or compatible Node 20.19+), npm, Docker Desktop + Compose or existing PostgreSQL, and a modern desktop browser with device permissions.

1. Extract or clone this standalone repository.
2. Copy `.env.example` to `.env`: `Copy-Item .env.example .env` on Windows PowerShell, or `cp .env.example .env` on macOS/Linux.
3. Generate a signing secret:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Replace `JWT_SECRET` in .env. Generate a second independent 64-hex-character secret with the same command, uncomment and fill `CHAT_ENCRYPTION_KEY` (required for production). Keep both secrets private and stable. Changing the encryption key without migrating existing chat makes old messages unreadable.
4. Run:

   ```sh
   docker compose up -d --wait
   npm ci
   npm run db:generate
   npm run db:push
   npm run dev
   ```

5. Open **http://localhost:5173**. Register a test account, create a room, copy its invite code and join from a second browser profile using another test account.

Database port: 5434. API: 4000. Vite UI: 5173. For a production-style local build, run `npm run build` then `npm start` and visit http://localhost:4000.

## Try the meeting

- Create a meeting and share its invite code only with intended participants.
- On the guest device, register and choose **Join a meeting**.
- Turn on the microphone and camera only if you choose, then allow browser permissions. Both participants should see remote video. Avoid sharing real private information in test rooms.
- Click **Share** in a supported desktop browser; choose a window/tab, then stop sharing.
- Open **Chat**, exchange messages, and reload the room to see encrypted-at-rest history.
- Open **Whiteboard** on both clients and draw.
- Open **Files**, select a small non-sensitive test file, and download it on the other client.
- Leave the meeting to stop local media tracks and close peer connections.

## Networking and deployment

WebRTC camera/microphone/screen-sharing APIs need a secure browser context: localhost is supported during development; public deployment requires HTTPS. Use a supported desktop browser for screen sharing. Device availability, corporate firewalls, and NAT may affect calls.

The default STUN URL is for development; production should configure a reliable STUN/TURN service:
- `STUN_URL`
- `TURN_URL` (typically turns:...)
- `TURN_USERNAME`
- `TURN_CREDENTIAL`

Use scoped, short-lived TURN credentials provided by your TURN service for real production traffic; the current demo expects server-provided configured credentials and exposes them to authenticated clients. Direct connections may fail across networks without TURN.

Deploy the Node server and PostgreSQL; build using `npm ci && npm run db:generate && npm run build`. Run `npm run db:migrate` to apply the checked-in initial migration. Set `NODE_ENV=production`, `DATABASE_URL`, a high-entropy JWT secret, independent `CHAT_ENCRYPTION_KEY`, and any STUN/TURN credentials in the host environment. Start `npm start`. Serve HTTPS/WSS at the same origin with WebSocket upgrades enabled.

## API overview

| Method | Endpoint | Access |
|---|---|---|
| GET | /api/health | Public |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | Account/session |
| GET | /api/auth/me | Signed-in |
| GET / POST | /api/rooms | Signed-in |
| POST | /api/rooms/join | Signed-in and valid invite |
| GET | /api/rooms/:id/messages | Room member |
| GET | /api/ice | Signed-in |

Socket events: meeting:join, meeting:leave, peer:joined, peer:left, signal, media, chat:send, chat:message, board:stroke, board:clear. Server validates membership, constrains signaling to peers in the same live room, validates strokes and rate-limits events.

## Tests

```sh
npm run build
npm test
```

Use a disposable test database. Tests verify AES-GCM round trip and tamper rejection, account and room permissions, actual Socket.IO presence, signaling relay, persistent encrypted chat, whiteboard synchronization, and leaving. They do not simulate physical camera hardware or internet TURN connectivity. Test these across your own devices before submission.

## Scope and privacy

This is a small-group, single-instance portfolio application, not a production video-conference service. Rooms use a bearer invite code: anyone with a valid code and an account may join. Do not share invite codes publicly. The application does not provide moderation, waiting rooms, invite revocation, email verification, recording or account recovery. The whiteboard is limited to 10,000 stored strokes in a live meeting. File transfers are limited to connected peers and stop if a peer disconnects. No automatic file opening; recipients should accept files from trusted teammates only. File names remain visible to users in the meeting. Mesh conferencing uses bandwidth and CPU per peer; use an SFU, TURN credentials with expiration, moderation, logging policies and multi-instance infrastructure for larger production deployments. Public deployment has not been provisioned.

## Repository structure

```
CodeAlpha_RealTimeCommunicationApp/
├── client/
│   ├── index.html
│   └── src/
│       ├── api.js
│       ├── main.jsx
│       ├── rtc.js
│       └── styles.css
├── server/
│   ├── prisma/             Schema and migration
│   ├── src/
│   │   ├── common.js       Shared auth / API foundation
│   │   ├── encryption.js   AES-GCM chat encryption
│   │   └── index.js        REST / realtime signaling
│   └── test/
├── .github/workflows/ci.yml
├── .env.example
├── compose.yaml
├── package.json
├── package-lock.json
└── vite.config.js
```

## CodeAlpha submission

Suggested repository: **CodeAlpha_RealTimeCommunicationApp**. Create an empty GitHub repository and use:

```sh
git init -b main
git add .
git commit -m "Complete CodeAlpha Task 4 - Relay real-time communication"
git remote add origin https://github.com/YOUR_USERNAME/CodeAlpha_RealTimeCommunicationApp.git
git push -u origin main
```

Replace YOUR_USERNAME. Record a short video using two fake/demo accounts and two browser profiles. Explain the signaling process, WebRTC data channel, screen sharing, whiteboard synchronization, and encrypted stored chat. Never expose private invite codes, .env values, or personal information in your public video.
