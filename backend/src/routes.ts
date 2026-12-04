import express from "express";
import Busboy from "busboy";
import { HttpError } from "./errors";
import { logger } from "./logger";

interface MultipartRequestInfo {
  fileName: string;
  fileSize: number;
}

const MAX_AUDIO_FILE_SIZE = 400 * 1024 * 1024;

function readMultipartRequest(
  request: express.Request,
  maxAudioFileSize: number,
): Promise<MultipartRequestInfo> {
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({
        headers: request.headers,
        // Busboy emits partsLimit when the configured count is reached, so 3 permits two parts.
        limits: { fields: 1, files: 1, parts: 3, fieldSize: 1024 * 1024, fileSize: maxAudioFileSize },
      });
    } catch (error) {
      reject(new HttpError(400, "Invalid multipart request", undefined, { cause: error }));
      return;
    }

    let fileName: string | undefined;
    let fileSize = 0;
    let payload: string | undefined;
    let invalidRequest = false;
    let audioTooLarge = false;

    parser.on("file", (name, stream, info) => {
      if (name !== "audio" || fileName !== undefined || !info.filename) invalidRequest = true;
      fileName = info.filename;
      stream.on("data", (chunk: Buffer) => { fileSize += chunk.length; });
      stream.on("limit", () => { audioTooLarge = true; });
      stream.on("error", reject);
      stream.resume();
    });
    parser.on("field", (name, value, info) => {
      if (name !== "payload" || payload !== undefined || info.valueTruncated) invalidRequest = true;
      payload = value;
    });
    parser.on("partsLimit", () => { invalidRequest = true; });
    parser.on("filesLimit", () => { invalidRequest = true; });
    parser.on("fieldsLimit", () => { invalidRequest = true; });
    parser.on("error", (error) =>
      reject(new HttpError(400, "Invalid multipart request", undefined, { cause: error }))
    );
    parser.on("close", () => {
      if (audioTooLarge) {
        reject(new HttpError(413, "Audio file exceeds the maximum allowed size"));
        return;
      }
      if (invalidRequest || fileName === undefined || payload === undefined) {
        reject(new HttpError(400, "Request must include one audio file and one payload"));
        return;
      }
      resolve({ fileName, fileSize });
    });

    request.pipe(parser);
  });
}

export function createRoutes(maxAudioFileSize = MAX_AUDIO_FILE_SIZE) {
  const router = express.Router();
  router.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  router.post("/tracks", async (request, response, next) => {
    if (!request.is("multipart/form-data")) {
      throw new HttpError(415, "Content-Type must be multipart/form-data");
    }
    try {
      const file = await readMultipartRequest(request, maxAudioFileSize);
      logger.info({
        audioReceived: true,
        fileName: file.fileName,
        fileSize: file.fileSize,
        payloadReceived: true,
      }, "Track audio and metadata received");
      response.status(202).json({ status: "accepted", forwarded: false });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
