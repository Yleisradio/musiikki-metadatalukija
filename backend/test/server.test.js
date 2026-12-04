const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const express = require("express");

process.env.LOG_LEVEL = "silent";
const { createApp } = require("../dist/server");
const { errorHandler } = require("../dist/errors");

async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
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

test("accepts audio and track JSON together as multipart data and only logs arrival", async (t) => {
  const url = await listen(t, http.createServer(createApp()));
  const boundary = "test-audio-and-payload";
  const body = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="audio"; filename="test.m4a"',
    "Content-Type: audio/mp4",
    "",
    "audio-bytes",
    `--${boundary}`,
    'Content-Disposition: form-data; name="payload"',
    "Content-Type: application/json",
    "",
    '{"tracks":[{"title":"Test"}]}',
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const response = await post(url, body, `multipart/form-data; boundary=${boundary}`);

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { status: "accepted", forwarded: false });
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
