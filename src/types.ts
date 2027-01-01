/**
 * SnapTrack — shared domain types.
 * All external source results are normalized into `SourceResult` and then
 * merged into the single internal `Track` model (spec 7.2).
 */

export interface TrackQuery {
  title: string;
  artist?: string;
  album?: string;
  /** seconds, when a length was extracted from the image */
  durationSec?: number;
  trackNo?: number;
  /** a lyric line detected in the image, used by Deep Search stage D2 */
  lyricHint?: string;
  /** BCP-47-ish hint of the script/language the title was detected in */
  lang?: string;
}

export type SourceTier = 1 | 2 | 3;

export type SourceCapability =
  | 'search'
  | 'metadata'
  | 'stream_url'
  | 'download'
  | 'embed';

/** A single result as returned by a connector, before scoring/merging. */
export interface SourceResult {
  sourceId: string;
  sourceLabel: string;
  tier: SourceTier;
  externalId: string;
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
  /** authorized playable stream URL (free/legal sources only) */
  streamUrl?: string;
  /** legitimately downloadable, DRM-free audio URL, or null when not permitted */
  downloadUrl?: string | null;
  /** official web page for the track (compliance deep link) */
  pageUrl?: string;
  isrc?: string;
  licenseNote?: string;
}

export type ConnectorState =
  | 'idle'
  | 'searching'
  | 'found'
  | 'not_found'
  | 'error'
  | 'rate_limited'
  | 'degraded'
  | 'disabled';

export interface ConnectorStatus {
  id: string;
  state: ConnectorState;
  latencyMs?: number;
  resultCount: number;
  message?: string;
}

/** Per-call context handed to every connector by the orchestrator. */
export interface SearchContext {
  /** abort when the user cancels or the per-track search is superseded */
  signal: AbortSignal;
  /** user-supplied key from the Settings screen (never bundled, never logged) */
  apiKey?: string;
  /** optional self-hosted proxy base URL for non-CORS APIs */
  proxyUrl?: string;
  log: (event: LogEvent) => void;
}

/**
 * The ONE interface every connector implements (spec 3.1).
 * Connectors must not import from each other — only from src/connector.ts,
 * src/types.ts and src/lib/*.
 */
export interface MusicSourceConnector {
  id: string;
  label: string;
  tier: SourceTier;
  homepage: string;
  capabilities: SourceCapability[];
  /** true when the API is directly callable from a browser (CORS-enabled) */
  corsEnabled: boolean;
  /** true when the API needs a user-supplied key (Settings screen) */
  requiresKey: boolean;
  keyLabel?: string;
  keyHelpUrl?: string;
  /** how the API is reached, e.g. "CORS" or "JSONP (no proxy needed)" */
  transportNote?: string;
  /** true when the connector is shipped disabled (e.g. needs an approved key) */
  disabledByDefault?: boolean;
  search(query: TrackQuery, ctx: SearchContext): Promise<SourceResult[]>;
  /** cheap reachability probe; must never throw */
  isAvailable(): Promise<boolean>;
}

/** A scored match from one source, attached to a merged Track. */
export interface TrackSourceMatch {
  sourceId: string;
  sourceLabel: string;
  tier: SourceTier;
  score: number;
  verdict: 'confirmed' | 'probable' | 'discarded';
  result: SourceResult;
}

/** The single internal Track model (spec 7.2). */
export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec?: number;
  artworkUrl?: string;
  sources: TrackSourceMatch[];
  bestSourceId?: string;
  /** 0-100 aggregated confidence from the shared scorer */
  confidence: number;
  streamUrl?: string;
  downloadUrl: string | null;
  /** official page + purchase/free alternatives for compliance display */
  pageUrl?: string;
  licenseNote?: string;
  /** deep search bookkeeping */
  deepStatus?: 'not_run' | 'running' | 'probable' | 'confirmed' | 'failed';
  deepLog?: DeepStageReport[];
}

export interface DeepStageReport {
  stage: 'D1' | 'D2' | 'D3' | 'D4' | 'D5';
  ran: boolean;
  summary: string;
  detail?: string;
}

/** One row of the editable extraction table (spec 2.5). */
export interface ExtractedTrack {
  id: string;
  enabled: boolean;
  trackNo?: number;
  title: string;
  artist: string;
  album: string;
  durationSec?: number;
  durationRaw?: string;
  lang?: string;
  /** OCR-derived confidence bucket shown to the user */
  confidence: 'high' | 'medium' | 'low';
  ocrConf?: number;
}

export interface LogEvent {
  ts: number;
  level: 'info' | 'warn' | 'error' | 'secret';
  scope: string;
  message: string;
  status?: number | string;
  latencyMs?: number;
}
