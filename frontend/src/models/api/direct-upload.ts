/** Controls upload cancellation, deadline, and progress reporting. */
export interface DirectUploadOptions {
  /** Cancels the in-flight upload when aborted. */
  signal?: AbortSignal;
  /** Maximum upload duration in milliseconds. */
  timeoutMs?: number;
  /** Receives rounded completion percentages from zero through one hundred. */
  onProgress?: (percentage: number) => void;
}

/** Browser-to-provider upload with progress, cancellation, and a bounded deadline. */
export function uploadFormData<T>(url: string, body: FormData, options: DirectUploadOptions = {}): Promise<T> {
  const { signal, timeoutMs = 60_000, onProgress } = options;

  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("The upload was cancelled."));
      return;
    }

    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.responseType = "json";
    request.timeout = timeoutMs;

    const abort = () => request.abort();
    signal?.addEventListener("abort", abort, { once: true });

    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });
    request.addEventListener("load", () => {
      signal?.removeEventListener("abort", abort);
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(100);
        resolve(request.response as T);
        return;
      }
      reject(new Error("The image provider rejected this upload. Check the file and try again."));
    });
    request.addEventListener("timeout", () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("The upload took too long. Check your connection and try again."));
    });
    request.addEventListener("abort", () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("The upload was cancelled."));
    });
    request.addEventListener("error", () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("The image provider could not be reached. Check your connection and try again."));
    });
    request.send(body);
  });
}
