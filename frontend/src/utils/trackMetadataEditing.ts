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

export function updateMetadataField<T>(metadata: T, path: MetadataPath, value: unknown, {
    mirrorPath
}: { mirrorPath?: MetadataPath } = {}): T {
    let updated = updateTrackValue(metadata, path, value);
    if (mirrorPath) updated = updateTrackValue(updated, mirrorPath, value);
    return updated;
}
