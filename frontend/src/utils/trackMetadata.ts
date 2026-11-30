import { canMapItunesMetadata, mapItunesMetadataToTrack } from "./metadataMappers/itunes";
import { AudioMetadata } from "../types";

const metadataMappers = [
    { canMap: canMapItunesMetadata, map: mapItunesMetadataToTrack }
];

export function mapMetadataToTrack(metadata: AudioMetadata) {
    const mapper = metadataMappers.find(({ canMap }) => canMap(metadata));
    return mapper ? mapper.map(metadata) : null;
}
