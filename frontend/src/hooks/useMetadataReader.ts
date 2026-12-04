import { SetStateAction, useCallback, useState } from "react";
import { useNotification } from "../components/Notifications";
import { readAudioMetadata } from "../services/readAudioMetadata";
import { MetadataResult, TrackMetadata } from "../types";

export function useMetadataReader() {
    const notify = useNotification();
    const [state, setState] = useState<{ fileName: string; metadata: MetadataResult | null }>({ fileName: "", metadata: null });
    const [audioFile, setAudioFile] = useState<File | null>(null);

    const handleFileUpload = useCallback(async (file: File | null) => {
        if (!file) return;

        setAudioFile(file);
        setState({ fileName: file.name, metadata: null });
        try {
            const result = await readAudioMetadata(file);
            if (result.status === "unrecognized") {
                notify("Tiedostosta ei löytynyt iTunes-lataukseen viittaavia metatietoja.", "danger");
                return;
            }
            setState((current) => ({ ...current, metadata: result }));
        } catch (error) {
            console.error("Error reading metadata:", error);
            notify("Tiedoston metatietoja ei voitu lukea. Tarkista tiedosto ja yritä uudelleen.", "danger");
        }
    }, [notify]);

    const setTrackMetadata = useCallback((nextMetadata: SetStateAction<TrackMetadata>) => {
        setState((current) => {
            if (!current.metadata) throw new Error("Cannot edit metadata before a file has been read");
            return {
                ...current,
                metadata: {
                    ...current.metadata,
                    trackMetadata: typeof nextMetadata === "function"
                        ? nextMetadata(current.metadata.trackMetadata)
                        : nextMetadata
                }
            };
        });
    }, []);

    return { ...state, audioFile, handleFileUpload, setTrackMetadata };
}
