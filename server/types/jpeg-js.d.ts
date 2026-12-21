declare module 'jpeg-js' {
  export interface RawImageData<T = Uint8Array> {
    width: number;
    height: number;
    data: T;
  }

  export function decode(
    jpegData: Buffer | Uint8Array,
    opts?: {
      useTArray?: boolean;
      colorTransform?: boolean;
      formatAsRGBA?: boolean;
      tolerantDecoding?: boolean;
      maxResolutionInMP?: number;
      maxMemoryUsageInMB?: number;
    },
  ): RawImageData<Uint8Array>;

  export function encode(
    imgData: { width: number; height: number; data: Buffer | Uint8Array },
    quality?: number,
  ): { width: number; height: number; data: Buffer };
}
