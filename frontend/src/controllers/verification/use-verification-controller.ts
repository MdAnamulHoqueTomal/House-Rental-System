import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createVerificationUploadSignature,
  getMyVerificationCases,
  submitVerificationCase,
  verifyVerificationDocument,
  type VerificationDocument,
} from "../../models/api/verification.api";
import { uploadFormData } from "../../models/api/direct-upload";

interface ApiErrorEnvelope {
  error?: { details?: { message?: string }[]; message?: string };
}

/** Keeps the API's authoritative validation message intact when it is safe to display. */
function getVerificationSubmissionError(error: unknown) {
  const apiError = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error : undefined;
  return (
    apiError?.details?.[0]?.message ??
    apiError?.message ??
    "Verification submission could not be completed. Please try again."
  );
}

/** Coordinates private verification-document upload and case submission without exposing provider secrets. */
export function useVerificationController() {
  const queryClient = useQueryClient();
  const uploadAbortController = useRef<AbortController | null>(null);
  const [documents, setDocuments] = useState<VerificationDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const cases = useQuery({
    queryKey: ["verification", "mine"],
    queryFn: ({ signal }) => getMyVerificationCases(signal),
  });
  useEffect(() => () => uploadAbortController.current?.abort(), []);
  const submit = useMutation({
    mutationFn: submitVerificationCase,
    onSuccess: () => {
      setDocuments([]);
      void queryClient.invalidateQueries({ queryKey: ["verification", "mine"] });
    },
    onError: (submitError) => setError(getVerificationSubmissionError(submitError)),
  });
  async function choose(file: File) {
    setError(null);
    if (isUploading) return;
    if (documents.length >= 10) {
      setError("Submit at most 10 verification documents.");
      return;
    }
    if (!file.type.match(/^image\/(jpeg|png|webp)$/) || file.size > 10_000_000) {
      setError("Use JPEG, PNG, or WebP under 10 MB.");
      return;
    }
    setIsUploading(true);
    setUploadProgress(0);
    const uploadController = new AbortController();
    uploadAbortController.current = uploadController;
    try {
      const checksum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      const { upload } = await createVerificationUploadSignature(uploadController.signal);
      const data = new FormData();
      data.set("file", file);
      data.set("api_key", upload.apiKey);
      data.set("timestamp", String(upload.timestamp));
      data.set("signature", upload.signature);
      data.set("folder", upload.folder);
      data.set("public_id", upload.publicId);
      data.set("type", upload.type);
      data.set("overwrite", "false");
      data.set("allowed_formats", upload.signedParameters.allowedFormats);
      const cloud = await uploadFormData<{ public_id: string; version: number }>(upload.uploadUrl, data, {
        signal: uploadController.signal,
        onProgress: setUploadProgress,
      });
      const { document } = await verifyVerificationDocument(
        cloud.public_id,
        cloud.version,
        checksum,
        uploadController.signal,
      );
      setDocuments((current) => [...current, document]);
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : "Please try again.";
      setError(`Private document upload failed: ${message}`);
    } finally {
      uploadAbortController.current = null;
      setIsUploading(false);
    }
  }
  return {
    documents,
    error,
    cases,
    submit,
    choose,
    isUploading,
    uploadProgress,
    cancelUpload: () => uploadAbortController.current?.abort(),
  };
}
