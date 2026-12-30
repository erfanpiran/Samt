export declare const RAW_50M_HASHES: {
  land: string;
  lakes: string;
  borders: string;
};

export interface WorldAtlas50mAsset {
  source: string;
  version: string;
  scale: number;
  hashes: {
    land: string;
    lakes: string;
    borders: string;
  };
  land: number[][][];
  lakes: number[][][];
  borders: number[][];
}

export declare function buildWorldAtlas50m(
  landText: string,
  lakesText: string,
  bordersText: string,
): WorldAtlas50mAsset;
