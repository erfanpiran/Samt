export declare const RAW_SHA256: string;
export interface WorldMapAsset {
  readonly source: string;
  readonly version: string;
  readonly rawSha256: string;
  readonly precisionDeg: number;
  readonly rings: number[][];
}
export declare function buildWorldMap(rawText: string): WorldMapAsset;
