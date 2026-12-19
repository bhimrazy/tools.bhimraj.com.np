import type { ImageErrorCode } from "./errors";
import type { CompressOptions, CompressResult, ImagePreview } from "./index";

export interface CompressRequest {
  id: number;
  file: Blob;
  options: CompressOptions;
}

export interface PreviewRequest {
  id: number;
  file: Blob;
  preview: true;
}

export interface CancelRequest {
  id: number;
  cancel: true;
}

export type WorkerRequest = CompressRequest | PreviewRequest | CancelRequest;

export type WorkerResponse =
  | { id: number; ok: true; result: CompressResult | ImagePreview }
  | { id: number; ok: false; code: ImageErrorCode; message: string };
