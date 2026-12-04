import { act, renderHook, screen } from "@testing-library/react";
import { NotificationProvider } from "../components/Notifications";
import { useSubmitTrackData } from "./useSubmitTrackData";
import { mapItunesMetadataToTrack } from "../utils/metadataMappers/itunes";
import { required } from "../testUtils/assertions";

const originalFetch = global.fetch;
const trackMetadata = mapItunesMetadataToTrack({ common: { title: "Test" } });
const audioFile = new File(["audio"], "test.m4a", { type: "audio/mp4" });

// The hook only reads these two response properties.
const response = (status: number) => ({ ok: status >= 200 && status < 300, status } as Response);

beforeEach(() => {
    global.fetch = jest.fn();
});

afterEach(() => {
    global.fetch = originalFetch;
});

test("does not send without track metadata", async () => {
    const { result } = renderHook(() => useSubmitTrackData(undefined, audioFile), { wrapper: NotificationProvider });
    await act(async () => { await result.current.handleSubmitTrackData(); });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(result.current.isSending).toBe(false);
});

test("uses the current edited payload and prevents another send while pending", async () => {
    let finish: ((value: Response) => void) | undefined;
    jest.mocked(global.fetch).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { result, rerender } = renderHook((metadata) => useSubmitTrackData(metadata, audioFile), {
        initialProps: trackMetadata,
        wrapper: NotificationProvider
    });
    const edited = mapItunesMetadataToTrack({ common: { title: "Edited" } });
    rerender(edited);

    let pending: Promise<void> | undefined;
    act(() => { pending = result.current.handleSubmitTrackData(); });
    expect(result.current.isSending).toBe(true);
    const [url, options] = jest.mocked(global.fetch).mock.calls[0];
    expect(url).toBe("/api/tracks");
    expect(options?.method).toBe("POST");
    expect(options?.headers).toBeUndefined();
    expect(options?.body).toBeInstanceOf(FormData);
    expect((options?.body as FormData).get("audio")).toBe(audioFile);
    expect(JSON.parse(String((options?.body as FormData).get("payload")))).toEqual(edited);
    await act(async () => { await result.current.handleSubmitTrackData(); });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
        required(finish)(response(201));
        await required(pending);
    });
    expect(result.current.isSending).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent("Metadata lähetetty onnistuneesti.");
});

test("distinguishes a logged-only response from persistent delivery", async () => {
    jest.mocked(global.fetch).mockResolvedValue(response(202));
    const { result } = renderHook(() => useSubmitTrackData(trackMetadata, audioFile), { wrapper: NotificationProvider });
    await act(async () => { await result.current.handleSubmitTrackData(); });
    expect(result.current.isSending).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent(
        "Metadata vastaanotettiin ja kirjattiin backendin lokiin, mutta sitä ei tallenneta pysyvästi."
    );
});

test.each([
    ["HTTP error", () => Promise.resolve(response(502)), "Metadatan lähetys epäonnistui (HTTP 502)."],
    ["network error", () => Promise.reject(new Error("Network unavailable")), "Network unavailable"],
    ["non-Error rejection", () => Promise.reject("Failed"), "Metadatan lähetys epäonnistui."]
])("logs and notifies a %s and restores the sending state", async (name, respond, message) => {
    jest.mocked(global.fetch).mockImplementationOnce(respond);
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
        const { result } = renderHook(() => useSubmitTrackData(trackMetadata, audioFile), { wrapper: NotificationProvider });
        await act(async () => { await result.current.handleSubmitTrackData(); });
        expect(result.current.isSending).toBe(false);
        expect(screen.getByRole("alert")).toHaveTextContent(message);
        expect(consoleError).toHaveBeenCalledWith("Error sending metadata:", expect.anything());
    } finally {
        consoleError.mockRestore();
    }
});
