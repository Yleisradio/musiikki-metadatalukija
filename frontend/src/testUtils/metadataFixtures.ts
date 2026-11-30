import { parseBlob } from "music-metadata-browser";
import { AudioMetadata, SummaryData } from "../types";
import { getSummaryData } from "../utils/audioMetadata";
import { mapMetadataToTrack } from "../utils/trackMetadata";

export function addItunesMarker<T extends AudioMetadata>(metadata: T) {
  return {
    ...metadata,
    native: {
      ...metadata.native,
      mp4: [...(metadata.native?.mp4 ?? []), { id: 'cnID', value: 12345 }]
    }
  };
}

export function mapRecognizedMetadata(metadata: AudioMetadata) {
  const result = mapMetadataToTrack(metadata);
  if (!result) throw new Error("Expected recognized metadata");
  return result;
}

export function createSummaryData(overrides: Partial<SummaryData> = {}): SummaryData {
  return { ...getSummaryData({}, 0), ...overrides };
}

// These parser mocks intentionally cover incomplete metadata from real files.
export function mockAudioParser(parser: typeof parseBlob) {
  return jest.mocked(parser) as jest.MockedFunction<(...args: Parameters<typeof parseBlob>) => Promise<AudioMetadata>>;
}
