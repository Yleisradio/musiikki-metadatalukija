"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRoutes = createRoutes;
const express_1 = __importDefault(require("express"));
const errors_1 = require("./errors");
const trackService_1 = require("./services/trackService");
function createRoutes(maxAudioFileSize = trackService_1.MAX_AUDIO_FILE_SIZE) {
    const router = express_1.default.Router();
    router.get("/health", (_request, response) => {
        response.json({ status: "ok" });
    });
    router.post("/tracks", async (request, response, next) => {
        if (!request.is("multipart/form-data")) {
            throw new errors_1.HttpError(415, "Content-Type must be multipart/form-data");
        }
        try {
            await (0, trackService_1.receiveTrackData)(request, maxAudioFileSize);
            response.status(202).json({ status: "accepted", forwarded: false });
        }
        catch (error) {
            next(error);
        }
    });
    return router;
}
