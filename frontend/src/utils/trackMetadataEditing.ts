import { MetadataPath } from "../types";

export function getValue(value: unknown, path: MetadataPath): unknown {
    return path.reduce<unknown>((current, key) =>
        current != null && typeof current === "object" ? Reflect.get(current, String(key)) : undefined, value);
}

function updateTrackValue<T>(track: T, path: MetadataPath, nextValue: unknown): T {
    if (!path.length || track == null || typeof track !== "object") {
        throw new Error("Cannot update metadata at the given path");
    }
    const [key, ...remainingPath] = path;
    const updated = Array.isArray(track) ? [...track] : { ...track };

    Reflect.set(updated, String(key), remainingPath.length
        ? updateTrackValue(Reflect.get(track, String(key)), remainingPath, nextValue)
        : nextValue);

    return updated as T;
}

export function hasTrackNumber(value: unknown) {
    return value !== "" && value != null && Number.isFinite(Number(value));
}

function makeTrackCatalogNumber(albumCatalogNumber: unknown, trackNumber: unknown) {
    if (!albumCatalogNumber || !hasTrackNumber(trackNumber)) return "";
    const number = Number(trackNumber);
    return `${albumCatalogNumber}-${number < 10 ? `0${number}` : number}`;
}

export function updateMetadataField<T>(metadata: T, path: MetadataPath, value: unknown, {
    mirrorPath,
    updateTrackCatalogNumber = false
}: { mirrorPath?: MetadataPath; updateTrackCatalogNumber?: boolean } = {}): T {
    let updated = updateTrackValue(metadata, path, value);
    if (mirrorPath) updated = updateTrackValue(updated, mirrorPath, value);

    if (updateTrackCatalogNumber) {
        const trackNumberPath = ["tracks", 0, "track_number"];
        const previousTrackNumber = getValue(metadata, trackNumberPath);
        const nextTrackNumber = getValue(updated, trackNumberPath);
        const albumCatalogNumber = getValue(updated, ["tracks", 0, "album", "custom", "CustomID"]);
        if (hasTrackNumber(nextTrackNumber) || hasTrackNumber(previousTrackNumber)) {
            updated = updateTrackValue(
                updated,
                ["tracks", 0, "custom", "CustomID"],
                makeTrackCatalogNumber(albumCatalogNumber, nextTrackNumber)
            );
        }
    }

    return updated;
}
