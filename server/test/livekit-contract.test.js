"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  liveKitConfigured,
  roomName,
  signLiveKitToken,
} = require("../live/routes");

function decodePayload(token) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

test("LiveKit configuration requires all three server-side credentials", () => {
  assert.equal(liveKitConfigured({ LIVEKIT_URL: "wss://example.livekit.cloud", LIVEKIT_API_KEY: "key123", LIVEKIT_API_SECRET: "1234567890123456" }), true);
  assert.equal(liveKitConfigured({ LIVEKIT_URL: "wss://example.livekit.cloud", LIVEKIT_API_KEY: "key123" }), false);
  assert.equal(liveKitConfigured({ LIVEKIT_API_KEY: "key123", LIVEKIT_API_SECRET: "1234567890123456" }), false);
  assert.equal(liveKitConfigured({ LIVEKIT_URL: "wss://example.livekit.cloud", LIVEKIT_API_KEY: "key", LIVEKIT_API_SECRET: "short" }), false);
});

test("LiveKit room names are deterministic and reject malformed identifiers", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";
  assert.equal(roomName(id), "e1-123e4567e89b42d3a456426614174000");
  assert.throws(() => roomName("not-a-uuid"), /Invalid room id/);
});

test("listener token is room-scoped, short-lived and cannot publish", () => {
  const token = signLiveKitToken({
    apiKey: "LK_test_key",
    apiSecret: "test-secret-that-is-long-enough",
    identity: "user-1",
    name: "Test User",
    room: "e1-room",
    role: "listener",
    ttlSeconds: 300,
  });
  const [header, payload, signature] = token.split(".");
  assert.equal(token.split(".").length, 3);
  assert.ok(signature.length > 20);
  assert.equal(JSON.parse(Buffer.from(header, "base64url").toString("utf8")).alg, "HS256");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  assert.equal(claims.iss, "LK_test_key");
  assert.equal(claims.sub, "user-1");
  assert.equal(claims.video.room, "e1-room");
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.canPublish, false);
  assert.equal(claims.video.canSubscribe, true);
  assert.ok(claims.exp - claims.iat <= 300);
  assert.ok(claims.exp > Math.floor(Date.now() / 1000));
});

test("host and speaker tokens may publish only into their assigned room", () => {
  for (const role of ["host", "speaker"]) {
    const claims = decodePayload(signLiveKitToken({
      apiKey: "LK_test_key",
      apiSecret: "test-secret-that-is-long-enough",
      identity: "user-2",
      room: "e1-hosted-room",
      role,
    }));
    assert.equal(claims.video.room, "e1-hosted-room");
    assert.equal(claims.video.canPublish, true);
    assert.equal(claims.video.canSubscribe, true);
    assert.equal(claims.video.roomAdmin, undefined);
  }
});

test("LiveKit token lifetime is clamped to the supported 60–600 second range", () => {
  const short = decodePayload(signLiveKitToken({
    apiKey: "LK_test_key", apiSecret: "test-secret-that-is-long-enough",
    identity: "user-3", room: "e1-room", ttlSeconds: 1,
  }));
  const long = decodePayload(signLiveKitToken({
    apiKey: "LK_test_key", apiSecret: "test-secret-that-is-long-enough",
    identity: "user-4", room: "e1-room", ttlSeconds: 3600,
  }));
  assert.equal(short.exp - short.iat, 60);
  assert.equal(long.exp - long.iat, 600);
});
