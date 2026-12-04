import express from "express";
import Busboy from "busboy";
import { randomUUID } from "node:crypto";
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { HttpError } from "../errors";
import { logger } from "../logger";

interface MultipartRequestInfo {
  fileName: string;
  fileSize: number;
  contentType: string;
  payload: string;
}

export const MAX_AUDIO_FILE_SIZE = 400 * 1024 * 1024;
const FORWARD_TIMEOUT_MS = 10 * 60 * 1000;

function readMultipartRequest(
  request: express.Request,
  filePath: string,
  maxAudioFileSize: number,
): Promise<MultipartRequestInfo> {
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({
        headers: request.headers,
        limits: { fields: 1, files: 1, parts: 3, fieldSize: 1024 * 1024, fileSize: maxAudioFileSize + 1 },
      });
    } catch (error) {
      reject(new HttpError(400, "Invalid multipart request", undefined, { cause: error }));
      return;
    }

    let fileName: string | undefined;
    let contentType = "application/octet-stream";
    let fileSize = 0;
    let payload: string | undefined;
    let invalidRequest = false;
    let audioTooLarge = false;
    let writeResult: Promise<unknown> | undefined;
    let parserError: unknown;
    let writeFailure: unknown;

    parser.on("file", (name, stream, info) => {
      if (name !== "audio" || fileName !== undefined || !info.filename) invalidRequest = true;
      fileName = info.filename;
      contentType = info.mimeType;
      stream.on("data", (chunk: Buffer) => { fileSize += chunk.length; });
      stream.on("limit", () => { audioTooLarge = true; });
      writeResult = pipeline(stream, createWriteStream(filePath)).then(
        () => undefined,
        (error: unknown) => {
          if (!parserError) {
            writeFailure = error;
            request.unpipe(parser);
            request.resume();
            parser.destroy(error instanceof Error ? error : new Error("Audio write failed"));
          }
          return error;
        },
      );
    });
    parser.on("field", (name, value, info) => {
      if (name !== "payload" || payload !== undefined || info.valueTruncated) invalidRequest = true;
      payload = value;
    });
    parser.on("partsLimit", () => { invalidRequest = true; });
    parser.on("filesLimit", () => { invalidRequest = true; });
    parser.on("fieldsLimit", () => { invalidRequest = true; });
    parser.on("error", (error) => { parserError = error; });
    request.on("aborted", () => parser.destroy(new Error("Request aborted")));
    parser.on("close", async () => {
      const writeError = await writeResult;
      if (writeFailure) {
        reject(writeFailure);
        return;
      }
      if (parserError) {
        reject(new HttpError(400, "Invalid multipart request", undefined, { cause: parserError }));
        return;
      }
      if (writeError) {
        reject(writeError);
        return;
      }
      if (audioTooLarge || fileSize > maxAudioFileSize) {
        reject(new HttpError(413, "Audio file exceeds the maximum allowed size"));
        return;
      }
      if (invalidRequest || fileName === undefined || payload === undefined) {
        reject(new HttpError(400, "Request must include one audio file and one payload"));
        return;
      }
      try {
        JSON.parse(payload);
      } catch {
        reject(new HttpError(400, "Invalid JSON payload"));
        return;
      }
      resolve({ fileName, fileSize, contentType, payload });
    });

    request.pipe(parser);
  });
}

function destination(name: string, id: string, resource: "metadata" | "audio"): URL {
  const value = process.env[name];
  if (!value) throw new HttpError(503, "Track forwarding is not configured", `${name} is not configured`);
  let base: URL;
  try {
    base = new URL(value);
  } catch {
    throw new HttpError(503, "Track forwarding is not configured", `${name} is invalid`);
  }
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new HttpError(503, "Track forwarding is not configured", `${name} is invalid`);
  }
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return new URL(`metadata-lukija/${id}/${resource}`, base);
}

function authorization(): string | undefined {
  const username = process.env.TRACK_FORWARD_USERNAME;
  const password = process.env.TRACK_FORWARD_PASSWORD;
  if (!username && !password) return undefined;
  if (!username || !password || username.includes(":")) {
    throw new HttpError(503, "Track forwarding is not configured", "Invalid track forwarding credentials");
  }
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

async function forward(
  url: URL,
  body: string | Blob,
  contentType: string,
  auth: string | undefined,
  id: string,
  resource: "metadata" | "audio",
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": contentType, ...(auth ? { authorization: auth } : {}) },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(502, "Track forwarding failed", `Track ${id} ${resource} forwarding failed`);
  }
  await response.body?.cancel();
  if (!response.ok) {
    throw new HttpError(502, "Track forwarding failed", `Track ${id} ${resource} forwarding returned HTTP ${response.status}`);
  }
}

export async function receiveTrackData(
  request: express.Request,
  maxAudioFileSize = MAX_AUDIO_FILE_SIZE,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "metadata-track-"));
  const filePath = join(directory, "audio");
  try {
    const file = await readMultipartRequest(request, filePath, maxAudioFileSize);
    const id = randomUUID();
    const metadataUrl = destination("TRACK_METADATA_BASE_URL", id, "metadata");
    const audioUrl = destination("TRACK_AUDIO_BASE_URL", id, "audio");
    const auth = authorization();
    await forward(metadataUrl, file.payload, "application/json", auth, id, "metadata");
    await forward(audioUrl, await openAsBlob(filePath), file.contentType, auth, id, "audio");
    logger.info({ id, fileName: file.fileName, fileSize: file.fileSize }, "Track audio and metadata forwarded");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
