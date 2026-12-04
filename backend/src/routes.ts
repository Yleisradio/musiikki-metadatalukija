import express from "express";
import { HttpError } from "./errors";
import { MAX_AUDIO_FILE_SIZE, receiveTrackData } from "./services/trackService";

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
      await receiveTrackData(request, maxAudioFileSize);
      response.status(202).json({ status: "accepted", forwarded: false });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
