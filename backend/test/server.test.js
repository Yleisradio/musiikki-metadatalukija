const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { Writable } = require("node:stream");
const { test } = require("node:test");
const express = require("express");

process.env.LOG_LEVEL = "silent";
const { createApp } = require("../dist/server");
const { errorHandler } = require("../dist/errors");

async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    if (!server.listening) return;
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  return `http://127.0.0.1:${server.address().port}`;
}

function post(url, body, contentType = "application/json") {
  return fetch(`${url}/tracks`, {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

function multipart(payload = '{"tracks":[{"title":"Test"}]}', audio = "audio-bytes") {
  const boundary = "test-audio-and-payload";
  const body = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="audio"; filename="test.m4a"',
    "Content-Type: audio/mp4",
    "",
    audio,
    `--${boundary}`,
    'Content-Disposition: form-data; name="payload"',
    "",
    payload,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return [body, `multipart/form-data; boundary=${boundary}`];
}

function configure(t, values) {
  for (const [key, value] of Object.entries(values)) {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
}

test("requires multipart data containing an audio file and JSON payload", async (t) => {
  const url = await listen(t, http.createServer(createApp()));
  assert.deepEqual(await (await fetch(`${url}/health`)).json(), { status: "ok" });

  for (const contentType of ["application/json", "text/plain"]) {
    const response = await post(url, "{}", contentType);
    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), { error: "Content-Type must be multipart/form-data" });
  }
  const missingParts = await post(
    url,
    '--test-boundary\r\nContent-Disposition: form-data; name="payload"\r\n\r\n{}\r\n--test-boundary--\r\n',
    "multipart/form-data; boundary=test-boundary",
  );
  assert.equal(missingParts.status, 400);
});

test("forwards metadata and audio separately with a shared unique ID and optional authentication", async (t) => {
  const requests = [];
  const upstream = await listen(t, http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(204).end();
  }));
  configure(t, {
    TRACK_METADATA_BASE_URL: `${upstream}/metadata-base`,
    TRACK_AUDIO_BASE_URL: `${upstream}/audio-base/`,
    TRACK_FORWARD_USERNAME: "developer",
    TRACK_FORWARD_PASSWORD: "password",
  });
  const url = await listen(t, http.createServer(createApp()));
  for (let i = 0; i < 2; i++) {
    const response = await post(url, ...multipart());
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { status: "accepted", forwarded: true });
  }
  assert.equal(requests.length, 4);
  const ids = [];
  for (let i = 0; i < requests.length; i += 2) {
    const [metadata, audio] = requests.slice(i, i + 2);
    const match = metadata.path.match(/^\/metadata-base\/metadata-lukija\/([^/]+)\/metadata$/);
    assert.ok(match);
    ids.push(match[1]);
    assert.equal(audio.path, `/audio-base/metadata-lukija/${match[1]}/audio`);
    for (const req of [metadata, audio]) {
      assert.equal(req.method, "POST");
      assert.equal(req.headers.authorization, `Basic ${Buffer.from("developer:password").toString("base64")}`);
    }
    assert.equal(metadata.headers["content-type"], "application/json");
    assert.equal(metadata.body.toString(), '{"tracks":[{"title":"Test"}]}');
    assert.equal(audio.headers["content-type"], "audio/mp4");
    assert.equal(audio.body.toString(), "audio-bytes");
  }
  assert.notEqual(ids[0], ids[1]);
});

test("does not forward invalid JSON or oversized audio", async (t) => {
  let requests = 0;
  const upstream = await listen(t, http.createServer((req, res) => {
    requests++;
    assert.equal(req.headers.authorization, undefined);
    req.resume();
    req.on("end", () => res.end());
  }));
  configure(t, {
    TRACK_METADATA_BASE_URL: upstream,
    TRACK_AUDIO_BASE_URL: upstream,
    TRACK_FORWARD_USERNAME: "",
    TRACK_FORWARD_PASSWORD: "",
  });
  const url = await listen(t, http.createServer(createApp(5)));
  assert.equal((await post(url, ...multipart("not JSON", "12345"))).status, 400);
  assert.equal((await post(url, ...multipart("{}", "123456"))).status, 413);
  assert.equal(requests, 0);
  assert.equal((await post(url, ...multipart("{}", "12345"))).status, 202);
  assert.equal(requests, 2);
});

test("returns an error when configuration is missing or incomplete", async (t) => {
  configure(t, {
    TRACK_METADATA_BASE_URL: undefined,
    TRACK_AUDIO_BASE_URL: undefined,
    TRACK_FORWARD_USERNAME: undefined,
    TRACK_FORWARD_PASSWORD: undefined,
  });
  const url = await listen(t, http.createServer(createApp()));
  const response = await post(url, ...multipart());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Track forwarding is not configured" });
  process.env.TRACK_METADATA_BASE_URL = "http://127.0.0.1:1";
  process.env.TRACK_AUDIO_BASE_URL = "http://127.0.0.1:1";
  process.env.TRACK_FORWARD_USERNAME = "developer";
  assert.equal((await post(url, ...multipart())).status, 503);
  process.env.TRACK_FORWARD_PASSWORD = "password";
  process.env.TRACK_METADATA_BASE_URL = "http://user:password@localhost/";
  assert.equal((await post(url, ...multipart())).status, 503);
});

test("returns a gateway error when the receiver is unreachable", async (t) => {
  const upstreamServer = http.createServer();
  const upstream = await listen(t, upstreamServer);
  await new Promise((resolve) => upstreamServer.close(resolve));
  configure(t, {
    TRACK_METADATA_BASE_URL: upstream,
    TRACK_AUDIO_BASE_URL: upstream,
    TRACK_FORWARD_USERNAME: undefined,
    TRACK_FORWARD_PASSWORD: undefined,
  });
  const url = await listen(t, http.createServer(createApp()));
  const response = await post(url, ...multipart());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Track forwarding failed" });
});

test("rejects incomplete multipart requests", async (t) => {
  const url = await listen(t, http.createServer(createApp()));
  const response = await post(
    url,
    '--boundary\r\nContent-Disposition: form-data; name="audio"; filename="test.m4a"\r\n\r\npartial',
    "multipart/form-data; boundary=boundary",
  );
  assert.equal(response.status, 400);
});

test("returns a server error if the temporary audio file cannot be written", async (t) => {
  const original = fs.createWriteStream;
  fs.createWriteStream = () => new Writable({
    write(_chunk, _encoding, callback) { callback(new Error("disk full")); },
  });
  t.after(() => { fs.createWriteStream = original; });
  const url = await listen(t, http.createServer(createApp()));
  const response = await post(url, ...multipart());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Internal server error" });
});

test("propagates upstream errors and does not send audio after metadata fails", async (t) => {
  const paths = [];
  const upstream = await listen(t, http.createServer((req, res) => {
    paths.push(req.url);
    req.resume();
    res.writeHead(500).end();
  }));
  configure(t, {
    TRACK_METADATA_BASE_URL: upstream,
    TRACK_AUDIO_BASE_URL: upstream,
    TRACK_FORWARD_USERNAME: undefined,
    TRACK_FORWARD_PASSWORD: undefined,
  });
  const url = await listen(t, http.createServer(createApp()));
  const response = await post(url, ...multipart());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Track forwarding failed" });
  assert.equal(paths.length, 1);
  assert.match(paths[0], /\/metadata$/);
});

test("returns an error if audio forwarding fails after metadata succeeds", async (t) => {
  const paths = [];
  const upstream = await listen(t, http.createServer((req, res) => {
    paths.push(req.url);
    req.resume();
    res.writeHead(req.url.endsWith("/audio") ? 500 : 204).end();
  }));
  configure(t, {
    TRACK_METADATA_BASE_URL: upstream,
    TRACK_AUDIO_BASE_URL: upstream,
    TRACK_FORWARD_USERNAME: undefined,
    TRACK_FORWARD_PASSWORD: undefined,
  });
  const url = await listen(t, http.createServer(createApp()));
  assert.equal((await post(url, ...multipart())).status, 502);
  assert.equal(paths.length, 2);
});
test("rejects audio files larger than the configured maximum", async (t) => {
  const url = await listen(t, http.createServer(createApp(5)));
  const boundary = "oversized-audio";
  const body = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="audio"; filename="test.m4a"',
    "Content-Type: audio/mp4",
    "",
    "123456",
    `--${boundary}`,
    'Content-Disposition: form-data; name="payload"',
    "",
    "{}",
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const response = await post(url, body, `multipart/form-data; boundary=${boundary}`);

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "Audio file exceeds the maximum allowed size" });
});

test("handles unexpected errors without exposing details", async (t) => {
  const app = express();
  app.get("/failure", () => { throw new Error("private details"); });
  app.use(errorHandler);
  const url = await listen(t, http.createServer(app));
  const response = await fetch(`${url}/failure`);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Internal server error" });
});
