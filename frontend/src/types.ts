export type MetadataPath = (string | number)[];

export interface AudioMetadata {
    common?: {
        title?: string;
        artists?: string[];
        artist?: string;
        composer?: string | string[];
        year?: number;
        isrc?: string | string[];
        album?: string;
        track?: { no?: number | string | null };
        genre?: string | string[];
        label?: string | string[];
        copyright?: string;
        picture?: { format: string; data: Uint8Array | string }[];
    };
    native?: Record<string, { id: string; value: unknown }[]>;
    format?: { duration?: number };
}

export interface TrackMetadata {
    tracks: {
        title: string;
        isrc: string;
        track_number: number | "";
        artists_master_ownerships: { artist: { full_name: string } }[];
        artists_publishing_ownerships: {
            artist: { full_name: string };
            rights_type: { key: string };
        }[];
        custom: TrackCustom;
        album: {
            title: string;
            artists_master_ownerships: { artist: { full_name: string } }[];
            master_ownerships: { label: { label_name: string } }[];
            album_ref: string;
            custom: TrackCustom;
        };
    }[];
}

interface TrackCustom {
    CustomID: string;
    finnish_content: boolean;
    yle_master: boolean;
}

export interface SummaryData {
    title: string;
    titleId: string;
    performers: string;
    songwriters: string[];
    year: string | number;
    isrc: string | string[];
    album: string;
    albumId: string;
    trackNumber: string;
    genre: string;
    label: string;
    durationFormatted: string;
    fileSize: string;
}

export interface MetadataResult {
    status: "success";
    originalMetadata: AudioMetadata;
    trackMetadata: TrackMetadata;
    albumArt: string | null;
    cleanData: SummaryData;
}
