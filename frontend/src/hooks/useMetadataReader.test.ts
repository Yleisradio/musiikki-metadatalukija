import { act, renderHook, screen } from "@testing-library/react";
import { NotificationProvider } from "../components/Notifications";
import { readAudioMetadata } from "../services/readAudioMetadata";
import { useMetadataReader } from "./useMetadataReader";
import { MetadataResult } from "../types";
import { createSummaryData } from "../testUtils/metadataFixtures";
import { mapItunesMetadataToTrack } from "../utils/metadataMappers/itunes";
import { required } from "../testUtils/assertions";

jest.mock("../services/readAudioMetadata", () => ({ readAudioMetadata: jest.fn() }));
const mockReadAudioMetadata = jest.mocked(readAudioMetadata);

beforeEach(() => {
    mockReadAudioMetadata.mockReset();
});

test("keeps the initial state when no file is selected", async () => {
    const { result } = renderHook(useMetadataReader, { wrapper: NotificationProvider });
    await act(async () => { await result.current.handleFileUpload(null); });
    expect(result.current.fileName).toBe("");
    expect(result.current.metadata).toBeNull();
    expect(readAudioMetadata).not.toHaveBeenCalled();
});

test("clears the previous result before reading and keeps edits separate from the original", async () => {
    const first: MetadataResult = {
        status: "success",
        originalMetadata: { common: { title: "Original" } },
        trackMetadata: mapItunesMetadataToTrack({ common: { title: "Original" } }),
        cleanData: createSummaryData({ title: "Original" }),
        albumArt: "data:image/png;base64,QQ=="
    };
    mockReadAudioMetadata.mockResolvedValueOnce(first);
    const { result } = renderHook(useMetadataReader, { wrapper: NotificationProvider });
    const file = new File([], "first.m4a");
    await act(async () => { await result.current.handleFileUpload(file); });
    expect(result.current.fileName).toBe("first.m4a");
    expect(result.current.audioFile).toBe(file);
    expect(result.current.metadata).toBe(first);
    expect(readAudioMetadata).toHaveBeenCalledWith(file);

    act(() => {
        result.current.setTrackMetadata({
            tracks: [{ ...first.trackMetadata.tracks[0], title: "Edited" }]
        });
    });
    act(() => {
        result.current.setTrackMetadata((current) => ({
            tracks: [{ ...current.tracks[0], isrc: "US1234567890" }]
        }));
    });
    const editedMetadata = required(result.current.metadata);
    expect(editedMetadata.trackMetadata.tracks[0])
        .toEqual({ ...first.trackMetadata.tracks[0], title: "Edited", isrc: "US1234567890" });
    expect(editedMetadata.originalMetadata).toBe(first.originalMetadata);
    expect(required(editedMetadata.originalMetadata.common).title).toBe("Original");
    expect(editedMetadata.cleanData).toBe(first.cleanData);

    let finish: ((value: Awaited<ReturnType<typeof readAudioMetadata>>) => void) | undefined;
    mockReadAudioMetadata.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let pending: Promise<void> | undefined;
    act(() => { pending = result.current.handleFileUpload(new File([], "next.m4a")); });
    expect(result.current.fileName).toBe("next.m4a");
    expect(result.current.audioFile).toBeInstanceOf(File);
    expect(result.current.audioFile?.name).toBe("next.m4a");
    expect(result.current.metadata).toBeNull();
    await act(async () => {
        required(finish)({ status: "unrecognized" });
        await required(pending);
    });
    expect(result.current.metadata).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(
        "Tiedostosta ei löytynyt iTunes-lataukseen viittaavia metatietoja."
    );
});

test("logs read failures and notifies without restoring an old result", async () => {
    const error = new Error("Broken audio");
    mockReadAudioMetadata.mockRejectedValue(error);
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
        const { result } = renderHook(useMetadataReader, { wrapper: NotificationProvider });
        await act(async () => {
            await result.current.handleFileUpload(new File([], "broken.mp3"));
        });
        expect(result.current.fileName).toBe("broken.mp3");
        expect(result.current.metadata).toBeNull();
        expect(consoleError).toHaveBeenCalledWith("Error reading metadata:", error);
        expect(screen.getByRole("alert")).toHaveTextContent(
            "Tiedoston metatietoja ei voitu lukea. Tarkista tiedosto ja yritä uudelleen."
        );
    } finally {
        consoleError.mockRestore();
    }
});
