import { useState } from "react";
import JsonMetadataPanel from "./JsonMetadataPanel";
import { authorRoles, DEFAULT_AUTHOR_ROLE } from "../utils/authorRoles";
import { getValue, hasTrackNumber, updateMetadataField } from "../utils/trackMetadataEditing";
import { AudioMetadata, MetadataPath, TrackMetadata } from "../types";

type SourcePath = MetadataPath | ((metadata: AudioMetadata) => MetadataPath | null);
interface Field {
    label: string;
    path: MetadataPath;
    mirrorPath?: MetadataPath;
    type?: "number" | "checkbox";
    disabled?: boolean;
    disabledWithTrackNumber?: boolean;
    updateTrackCatalogNumber?: boolean;
    emptyValueFallback?: string;
    validLengths?: number[];
    validationMessage?: string;
    columnClass?: string;
    sourcePath?: SourcePath;
}

function getNativeTagValuePath(metadata: AudioMetadata, matchesTag: (id: string) => boolean): MetadataPath | null {
    for (const [format, tags] of Object.entries(metadata?.native ?? {})) {
        const index = tags.findIndex((tag) => matchesTag(String(tag.id ?? "").toLowerCase()));
        if (index !== -1) return ["native", format, index, "value"];
    }
    return null;
}

function hasSourceValue(value: unknown) {
    if (value == null) return false;
    if (typeof value === "string") return value.trim() !== "";
    if (Array.isArray(value)) {
        return value.some((item) =>
            typeof item === "string" ? item.trim() !== "" : item != null
        );
    }
    return true;
}

function getComposerSourcePath(metadata: AudioMetadata): MetadataPath | null {
    if (hasSourceValue(metadata?.common?.composer)) return ["common", "composer"];
    return getNativeTagValuePath(metadata, (id) => id === "©wrt");
}

function resolveSourcePath(metadata: AudioMetadata, sourcePath?: SourcePath | null): MetadataPath | null {
    if (!sourcePath) return null;
    if (typeof sourcePath === "function") return sourcePath(metadata);
    return hasSourceValue(getValue(metadata, sourcePath)) ? sourcePath : null;
}

function getNativeIsrcPath(metadata: AudioMetadata): MetadataPath | null {
    return getNativeTagValuePath(metadata, (id) =>
        id === "xid " || id.includes("isrc") || id.includes("ufid")
    );
}

function getLabelSourcePath(metadata: AudioMetadata): MetadataPath | null {
    if (hasSourceValue(metadata?.common?.label)) return ["common", "label"];
    return getNativeTagValuePath(metadata, (id) => id === "cprt");
}

const fields: Field[] = [
    {
        label: "Kartuntatunnus (albumi)",
        path: ["album", "custom", "CustomID"],
        updateTrackCatalogNumber: true
    },
    { label: "Kartuntatunnus (track)", path: ["custom", "CustomID"], disabledWithTrackNumber: true },
    { label: "Kappaleen nimi", path: ["title"], sourcePath: ["common", "title"] },
    {
        label: "Uranumero",
        path: ["track_number"],
        type: "number",
        sourcePath: ["common", "track", "no"],
        updateTrackCatalogNumber: true
    },
    { label: "Albumin nimi", path: ["album", "title"], emptyValueFallback: " " },
    {
        label: "Esittäjän nimi",
        path: ["artists_master_ownerships", 0, "artist", "full_name"],
        mirrorPath: ["album", "artists_master_ownerships", 0, "artist", "full_name"],
        sourcePath: (metadata) => hasSourceValue(metadata?.common?.artists)
            ? ["common", "artists"]
            : ["common", "artist"]
    },
    {
        label: "ISRC",
        path: ["isrc"],
        validLengths: [0, 12],
        validationMessage: "ISRC-kentän pituuden on oltava 0 tai 12 merkkiä.",
        sourcePath: (metadata) => hasSourceValue(metadata?.common?.isrc)
            ? ["common", "isrc"]
            : getNativeIsrcPath(metadata)
    },
    {
        label: "Levy-yhtiö",
        path: ["album", "master_ownerships", 0, "label", "label_name"],
        sourcePath: getLabelSourcePath
    },
    {
        label: "Kataloginumero",
        path: ["album", "album_ref"],
        columnClass: "col-12"
    },
    {
        label: "Fennica",
        path: ["custom", "finnish_content"],
        mirrorPath: ["album", "custom", "finnish_content"],
        type: "checkbox",
        columnClass: "col-6"
    },
    {
        label: "Yle Master",
        path: ["custom", "yle_master"],
        mirrorPath: ["album", "custom", "yle_master"],
        type: "checkbox",
        disabled: true,
        columnClass: "col-6"
    }
];

const newAuthor = {
    artist: { full_name: "" },
    rights_type: { key: DEFAULT_AUTHOR_ROLE }
};

function MetadataView({ trackMetadata, originalMetadata, onTrackMetadataChange, onSend, isSending }: {
    trackMetadata: TrackMetadata;
    originalMetadata: AudioMetadata;
    onTrackMetadataChange: (metadata: TrackMetadata) => void;
    onSend?: () => void;
    isSending: boolean;
}) {
    const [showForm, setShowForm] = useState(true);
    const [showEdited, setShowEdited] = useState(true);
    const [showOriginal, setShowOriginal] = useState(true);
    const [highlightedPaths, setHighlightedPaths] = useState<{ edited: MetadataPath[]; original: MetadataPath[] }>({ edited: [], original: [] });
    const visiblePanels = Number(showForm) + Number(showEdited) + Number(showOriginal);
    const columnClass = `col-12 col-xl-${12 / Math.max(visiblePanels, 1)}`;
    const authors = trackMetadata.tracks[0]?.artists_publishing_ownerships ?? [];

    const handleFieldChange = (path: MetadataPath, value: unknown, mirrorPath?: MetadataPath, updateTrackCatalogNumber?: boolean) => {
        onTrackMetadataChange(updateMetadataField(trackMetadata, path, value, {
            mirrorPath,
            updateTrackCatalogNumber
        }));
    };

    const handleFieldFocus = (editedPaths: MetadataPath[], sourcePath?: SourcePath | null) => {
        const originalPath = resolveSourcePath(originalMetadata, sourcePath);
        setHighlightedPaths({
            edited: editedPaths,
            original: originalPath ? [originalPath] : []
        });
    };

    const renderField = ({
        label,
        path,
        mirrorPath,
        type,
        disabled,
        disabledWithTrackNumber,
        updateTrackCatalogNumber,
        emptyValueFallback,
        validLengths,
        validationMessage,
        columnClass: fieldColumnClass,
        sourcePath
    }: Field) => {
        const trackPath = ["tracks", 0, ...path];
        const mirrorTrackPath = mirrorPath
            ? ["tracks", 0, ...mirrorPath]
            : undefined;
        const id = `metadata-field-${trackPath.join("-")}`;
        const value = getValue(trackMetadata, trackPath);
        if (value != null && typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
            throw new Error(`Invalid metadata field value at ${trackPath.join(".")}`);
        }
        const trackNumber = getValue(trackMetadata, ["tracks", 0, "track_number"]);
        const isDisabled = disabled || (disabledWithTrackNumber && hasTrackNumber(trackNumber));
        const isValidLength = !validLengths || validLengths.includes(String(value ?? "").length);
        const focusField = () => handleFieldFocus(
            mirrorTrackPath ? [trackPath, mirrorTrackPath] : [trackPath],
            sourcePath
        );

        return (
            <div
                className={`${fieldColumnClass || `col-12 col-md-6${showEdited && showOriginal ? " col-xl-12" : ""}`}${isDisabled ? " disabled-metadata-field" : ""}`}
                key={label}
                role={isDisabled ? "button" : undefined}
                tabIndex={isDisabled ? 0 : undefined}
                aria-label={isDisabled ? `${label} (disabloitu)` : undefined}
                aria-disabled={isDisabled || undefined}
                onClick={isDisabled ? focusField : undefined}
                onKeyDown={isDisabled ? (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        focusField();
                    }
                } : undefined}
            >
                <label className="form-label" htmlFor={id}>{label}</label>
                {type === "checkbox" ? (
                    <div className="form-check">
                        <input
                            id={id}
                            className="form-check-input"
                            type="checkbox"
                            checked={Boolean(value)}
                            disabled={isDisabled}
                            style={isDisabled ? { pointerEvents: "none" } : undefined}
                            title={isDisabled ? "Disabloitu" : undefined}
                            onFocus={focusField}
                            onChange={(event) =>
                                handleFieldChange(trackPath, event.target.checked, mirrorTrackPath)
                            }
                        />
                    </div>
                ) : (
                    <input
                        id={id}
                        className={`form-control${isValidLength ? "" : " border-warning bg-warning-subtle"}`}
                        type={type || "text"}
                        value={typeof value === "boolean" ? String(value) : value ?? ""}
                        disabled={isDisabled}
                        style={isDisabled ? { pointerEvents: "none" } : undefined}
                        aria-invalid={!isValidLength}
                        title={isDisabled
                            ? "Disabloitu"
                            : (isValidLength ? undefined : "ISRC-koodin tulee olla 12 merkkiä pitkä tai tyhjä.")}
                        onFocus={focusField}
                        onChange={(event) => {
                            const nextValue = type === "number"
                                ? (event.target.value === ""
                                    ? ""
                                    : Number(event.target.value))
                                : event.target.value;
                            const isInitialFallback = emptyValueFallback
                                && value === emptyValueFallback
                                && typeof nextValue === "string"
                                && nextValue.startsWith(emptyValueFallback);
                            const normalizedValue = emptyValueFallback
                                ? (isInitialFallback
                                    ? nextValue.slice(emptyValueFallback.length) || emptyValueFallback
                                    : nextValue || emptyValueFallback)
                                : nextValue;
                            handleFieldChange(trackPath, normalizedValue, mirrorTrackPath, updateTrackCatalogNumber);
                        }}
                    />
                )}
                {!isValidLength && validationMessage && (
                    <div className="form-text text-warning-emphasis" role="alert">
                        {validationMessage}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <div className="d-flex flex-wrap gap-2">
                <button type="button" className={`btn ${showForm ? "btn-primary" : "btn-outline-secondary"}`}
                    aria-pressed={showForm} onClick={() => setShowForm((visible) => !visible)}>
                    Metadatalomake
                </button>
                <button type="button" className={`btn ${showEdited ? "btn-primary" : "btn-outline-secondary"}`}
                    aria-pressed={showEdited} onClick={() => setShowEdited((visible) => !visible)}>
                    Muokattu metadata
                </button>
                <button type="button" className={`btn ${showOriginal ? "btn-primary" : "btn-outline-secondary"}`}
                    aria-pressed={showOriginal} onClick={() => setShowOriginal((visible) => !visible)}>
                    Alkuperäinen metadata
                </button>
            </div>
            <button
                type="button"
                className="btn btn-success ms-auto"
                onClick={onSend}
                disabled={!onSend || isSending}
            >
                {isSending ? "Lähetetään..." : "Lähetä"}
            </button>
        </div>
        <div className="row g-4 text-start align-items-start">
            {showForm && (
            <div className={columnClass}>
                <h2 className="h5 mb-3">Metadatalomake</h2>
                <section className="card card-body shadow-sm metadata-card">
                    <form className="row g-3" onSubmit={(event) => event.preventDefault()}>
                        {fields.slice(0, 5).map(renderField)}
                        <div className="col-12 border-top pt-3">
                            <div className="d-flex align-items-center gap-2 mb-2">
                                <h3 className="h6 mb-0">Tekijät</h3>
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={() => handleFieldChange(
                                        ["tracks", 0, "artists_publishing_ownerships"],
                                        [...authors, newAuthor]
                                    )}
                                >
                                    + Lisää tekijä
                                </button>
                            </div>
                            <div className="row g-3">
                                {authors
                                    .map((author, index) => {
                                        const namePath = [
                                            "tracks", 0, "artists_publishing_ownerships", index, "artist", "full_name"
                                        ];
                                        const rolePath = [
                                            "tracks", 0, "artists_publishing_ownerships", index, "rights_type", "key"
                                        ];
                                        const nameId = `metadata-author-name-${index}`;
                                        const roleId = `metadata-author-role-${index}`;

                                        return (
                                            <div className="col-12" key={index}>
                                                <div className="row g-3">
                                                    <div className="col-12 col-md-5">
                                                        <label className="form-label" htmlFor={nameId}>
                                                            Tekijä
                                                        </label>
                                                        <input
                                                            id={nameId}
                                                            className="form-control"
                                                            type="text"
                                                            value={author.artist?.full_name ?? ""}
                                                            onFocus={() => handleFieldFocus(
                                                                [namePath],
                                                                getComposerSourcePath
                                                            )}
                                                            onChange={(event) =>
                                                                handleFieldChange(namePath, event.target.value)
                                                            }
                                                        />
                                                    </div>
                                                    <div className="col-12 col-md-5">
                                                        <label className="form-label" htmlFor={roleId}>
                                                            Rooli
                                                        </label>
                                                        <select
                                                            id={roleId}
                                                            className="form-select"
                                                            value={author.rights_type?.key || DEFAULT_AUTHOR_ROLE}
                                                            onFocus={() => handleFieldFocus([rolePath], null)}
                                                            onChange={(event) =>
                                                                handleFieldChange(rolePath, event.target.value)
                                                            }
                                                        >
                                                            {authorRoles.map(({ label, value }) => (
                                                                <option key={value} value={value}>{label}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div className="col-12 col-md-2 d-flex align-items-end justify-content-end">
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-danger"
                                                            aria-label={`Poista tekijä ${index + 1}`}
                                                            onClick={() => handleFieldChange(
                                                                ["tracks", 0, "artists_publishing_ownerships"],
                                                                authors.filter((_, authorIndex) => authorIndex !== index)
                                                            )}
                                                        >
                                                            −
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                            </div>
                        </div>
                        <div className="col-12 border-top pt-3">
                            <div className="row g-3">
                                {fields.slice(5).map(renderField)}
                            </div>
                        </div>
                    </form>
                </section>
            </div>
            )}
            {showEdited && (
                <div className={`${columnClass} metadata-panel-sticky`}>
                    <JsonMetadataPanel
                        title="Muokattu metadata"
                        data={trackMetadata}
                        headingId="edited-metadata-heading"
                        highlightedPaths={highlightedPaths.edited}
                    />
                </div>
            )}
            {showOriginal && (
                <div className={`${columnClass} metadata-panel-sticky`}>
                    <JsonMetadataPanel
                        title="Alkuperäinen metadata"
                        data={originalMetadata}
                        headingId="original-metadata-heading"
                        highlightedPaths={highlightedPaths.original}
                    />
                </div>
            )}
        </div>
        </div>
    );
}

export default MetadataView;
