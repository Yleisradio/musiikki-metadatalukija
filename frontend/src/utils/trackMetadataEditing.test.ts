import { getValue, updateMetadataField } from "./trackMetadataEditing";

function createMetadata(trackNumber: number | string = 3) {
    return {
        tracks: [{
            title: "Original",
            track_number: trackNumber,
            custom: { finnish_content: "no", yle_master: "no" },
            artists_master_ownerships: [{ artist: { full_name: "Artist" } }],
            artists_publishing_ownerships: [
                { artist: { full_name: "Writer" }, rights_type: { key: "author" } }
            ],
            album: {
                custom: { CustomID: "DIGI" },
                artists_master_ownerships: [{ artist: { full_name: "Artist" } }]
            }
        }]
    };
}

function deepFreeze<T extends object>(value: T): T {
    Object.values(value).forEach((child) => {
        if (child && typeof child === "object") deepFreeze(child);
    });
    return Object.freeze(value);
}

test("reads nested array paths and returns undefined for missing values", () => {
    const metadata = createMetadata();
    expect(getValue(metadata, ["tracks", 0, "title"])).toBe("Original");
    expect(getValue(metadata, ["tracks", 1, "title"])).toBeUndefined();
});

test("updates a nested array immutably without replacing unaffected branches", () => {
    const metadata = deepFreeze(createMetadata());
    const updated = updateMetadataField(metadata,
        ["tracks", 0, "artists_publishing_ownerships", 0, "artist", "full_name"], "New writer");
    expect(updated.tracks[0].artists_publishing_ownerships[0].artist.full_name).toBe("New writer");
    expect(metadata.tracks[0].artists_publishing_ownerships[0].artist.full_name).toBe("Writer");
    expect(Array.isArray(updated.tracks)).toBe(true);
    expect(Array.isArray(updated.tracks[0].artists_publishing_ownerships)).toBe(true);
    expect(updated.tracks[0].album).toBe(metadata.tracks[0].album);
});

test.each([
    [
        ["artists_master_ownerships", 0, "artist", "full_name"],
        ["album", "artists_master_ownerships", 0, "artist", "full_name"],
        "New artist"
    ]
])("mirrors the edited %s value onto the album", (path, mirrorPath, value) => {
    const metadata = deepFreeze(createMetadata());
    const updated = updateMetadataField(metadata, ["tracks", 0, ...path], value, {
        mirrorPath: ["tracks", 0, ...mirrorPath]
    });
    expect(getValue(updated, ["tracks", 0, ...path])).toBe(value);
    expect(getValue(updated, ["tracks", 0, ...mirrorPath])).toBe(value);
    expect(getValue(metadata, ["tracks", 0, ...path])).not.toBe(value);
    expect(getValue(metadata, ["tracks", 0, ...mirrorPath])).not.toBe(value);
});
