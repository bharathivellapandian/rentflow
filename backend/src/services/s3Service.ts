import { randomUUID } from "node:crypto";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { bucketName, s3Client } from "../config/s3";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const allowedContentTypes = new Set([
  "application/pdf",
  "application/msword",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export async function createLegalDocumentUploadUrl(contentType: string) {
  if (!allowedContentTypes.has(contentType)) {
    throw new Error("Only PDF, DOC, and DOCX files are allowed.");
  }

  const objectKey = `legal-documents/${randomUUID()}`;

  const uploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: contentType,
    }),
    { expiresIn: 300 },
  );
    return { uploadUrl, objectKey };
}
export async function createVendorEstimateUploadUrl(
  contentType: string,
  assignmentId: string,
) {
  const allowedImageTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
  ]);

  if (!allowedImageTypes.has(contentType)) {
    throw new Error("Only JPEG, PNG, and WebP estimate images are allowed.");
  }

  const objectKey = `vendor-estimates/${assignmentId}/${randomUUID()}`;

  const uploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: contentType,
    }),
    { expiresIn: 300 },
  );

  return { uploadUrl, objectKey };
}

// Function to create a signed download URL for a legal document stored in s3//
export async function createLegalDocumentDownloadUrl(
  storageKey: string,
  fileName: string,
  mimeType: string | null,
) {
  if (!storageKey.startsWith("legal-documents/")) {
    throw new Error("Invalid document storage key.");
  }

  const downloadUrl = await getSignedUrl(
    s3Client,
    new GetObjectCommand({
      Bucket: bucketName,
      Key: storageKey,
      ResponseContentType: mimeType || "application/octet-stream",
      ResponseContentDisposition:
        `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    }),
    { expiresIn: 300 },
  );

  return { downloadUrl };
}
export async function createVendorEstimateDownloadUrl(
  storageKey: string,
  fileName: string,
  mimeType: string,
) {
  if (!storageKey.startsWith("vendor-estimates/")) {
    throw new Error("Invalid vendor estimate storage key.");
  }

  const downloadUrl = await getSignedUrl(
    s3Client,
    new GetObjectCommand({
      Bucket: bucketName,
      Key: storageKey,
      ResponseContentType: mimeType,
      ResponseContentDisposition:
        `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    }),
    { expiresIn: 300 },
  );

  return { downloadUrl };
}