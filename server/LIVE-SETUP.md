# Ethio Live setup

Ethio Live owns live rooms. Ethio Social must not contain a Live Rooms feature or a live-room API.

## Required server configuration

Set these secrets on the Ethio One API Render service (never in browser code):

- LIVEKIT_URL: LiveKit server URL, for example wss://your-project.livekit.cloud
- LIVEKIT_API_KEY: LiveKit API key
- LIVEKIT_API_SECRET: LiveKit API secret

The browser receives only the public LiveKit URL and short-lived participant tokens. Tokens expire after five minutes; a client must rejoin to refresh. A room supports up to eight speakers (including its host) plus listeners. Rooms expire after three hours unless ended earlier by the host.

## Database

Apply server/schema/031_ethio_live_rooms.sql to the production Neon database before enabling the service. The API does not auto-run schema migrations. Verify the migration ledger contains 031_ethio_live_rooms.

## Browser client

The Ethio Live page loads the pinned LiveKit JavaScript client from jsDelivr. The page needs an internet connection for the media SDK and LiveKit signaling/media transport. It does not claim offline live streaming.

## Security notes

- LiveKit credentials remain server-side.
- All room operations require an active Ethio ID session.
- Only the host can promote/demote speakers or end the room.
- A maximum of eight active publishers is enforced under a room row lock.
- A speaker role change requires that participant to reconnect to receive a new short-lived token.
- Ending a room attempts a LiveKit DeleteRoom call; the database room is marked ended even if LiveKit is temporarily unreachable.
