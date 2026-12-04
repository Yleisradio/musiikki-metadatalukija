import { useCallback, useState } from "react";
import { useNotification } from "../components/Notifications";
import { TrackMetadata } from "../types";

export function useSubmitTrackData(trackMetadata: TrackMetadata | undefined, audioFile: File | null) {
    const notify = useNotification();
    const [isSending, setIsSending] = useState(false);

    const handleSubmitTrackData = useCallback(async () => {
        if (!trackMetadata || !audioFile || isSending) return;

        setIsSending(true);
        try {
            const formData = new FormData();
            formData.append("audio", audioFile);
            formData.append("payload", JSON.stringify(trackMetadata));
            const response = await fetch("/api/tracks", {
                method: "POST",
                body: formData
            });
            if (!response.ok) {
                throw new Error(`Metadatan lähetys epäonnistui (HTTP ${response.status}).`);
            }
            if (response.status === 202) {
                notify(
                    "Metadata vastaanotettiin ja kirjattiin backendin lokiin, mutta sitä ei tallenneta pysyvästi.",
                    "info"
                );
            } else {
                notify("Metadata lähetetty onnistuneesti.", "success");
            }
        } catch (error) {
            console.error("Error sending metadata:", error);
            notify(
                error instanceof Error
                    ? error.message
                    : "Metadatan lähetys epäonnistui.",
                "danger"
            );
        } finally {
            setIsSending(false);
        }
    }, [audioFile, isSending, notify, trackMetadata]);

    return { isSending, handleSubmitTrackData };
}
