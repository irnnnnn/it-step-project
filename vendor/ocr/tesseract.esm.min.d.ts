export interface TesseractWorker {
  setParameters(params: Record<string, string>): Promise<unknown>;
  recognize(
    image: HTMLCanvasElement | Blob | string,
    opts?: Record<string, unknown>,
    output?: { text?: boolean; blocks?: boolean },
  ): Promise<{
    data: {
      text: string;
      confidence: number;
      blocks: Array<{
        paragraphs: Array<{
          lines: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
        }>;
      }> | null;
    };
  }>;
  terminate(): Promise<unknown>;
}

declare const tesseract: {
  createWorker: (
    langs?: string | string[],
    oem?: number,
    options?: {
      workerPath?: string;
      corePath?: string;
      langPath?: string;
      workerBlobURL?: boolean;
      gzip?: boolean;
      cacheMethod?: string;
      errorHandler?: (error: unknown) => void;
      logger?: (message: { status: string; progress: number }) => void;
    },
  ) => Promise<TesseractWorker>;
  OEM: { LSTM_ONLY: number };
  PSM: { SINGLE_BLOCK: string; SINGLE_COLUMN: string };
};

export default tesseract;
