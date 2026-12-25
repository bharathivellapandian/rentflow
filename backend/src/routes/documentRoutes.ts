import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { createLegalDocumentUploadUrl } from "../services/s3Service";
import { pool } from "../config/database";
import type { AuthenticatedRequest } from "../middleware/authenticate";
import { createLegalDocumentDownloadUrl } from "../services/s3Service";

const router = Router();
router.get("/ping", (_req, res) => {
  res.json({ documentsRouter: "loaded" });
});

router.post(
  "/upload-url",
  authenticate,
  authorize("ADMIN", "OWNER", "TENANT"),
  async (req, res) => {
    const { contentType } = req.body as { contentType?: unknown };

    if (typeof contentType !== "string") {
      res.status(400).json({ message: "A file content type is required." });
      return;
    }

const titleValue = body.title ?? body.request_title;
const title = typeof titleValue === "string" ? titleValue.trim() : "";

if (!title || title.length > 200) {
  res.status(400).json({
    message: "Enter a request title (up to 200 characters).",
  });
  return;
}

const priorityValue =
  typeof body.priority === "string" ? body.priority.toLowerCase() : "medium";

const descriptionParts: string[] = [];
if (typeof body.category === "string" && body.category.trim()) {
  descriptionParts.push(`Category: ${body.category.trim()}`);
}
if (typeof body.description === "string" && body.description.trim()) {
  descriptionParts.push(body.description.trim());
}
const description = descriptionParts.join("\n\n") || null;

    try {
      const result = await createLegalDocumentUploadUrl(contentType);
      res.status(200).json(result);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Only PDF, DOC, and DOCX files are allowed."
      ) {
        res.status(400).json({ message: error.message });
        return;
      }

      console.error("Could not create S3 upload link:", error);
      res.status(500).json({ message: "Could not create an upload link." });
    }
  },
);

router.post(
  "/",
  authenticate,
  authorize("ADMIN", "OWNER", "TENANT"),
  async (req, res) => {
    const { fileName, storageKey, mimeType, documentType } = req.body as {
      fileName?: unknown;
      storageKey?: unknown;
      mimeType?: unknown;
      documentType?: unknown;
    };

    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (
      typeof fileName !== "string" ||
      !fileName.trim() ||
      typeof storageKey !== "string" ||
      !storageKey.startsWith("legal-documents/") ||
      typeof mimeType !== "string" ||
      (documentType !== "legal" && documentType !== "tenant")
    ) {
      res.status(400).json({ message: "Invalid document details." });
      return;
    }

    try {
      let tenantId: string | null = null;

      if (user.role === "TENANT" && documentType === "tenant") {
        const tenantResult = await pool.query(
          "SELECT id FROM tenants WHERE user_id = $1",
          [user.sub],
        );

        if (tenantResult.rows.length === 0) {
          res.status(404).json({ message: "Tenant profile not found." });
          return;
        }

        tenantId = tenantResult.rows[0].id;
      }

      const category =
        documentType === "legal" ? "legal" : "tenant_evidence";

      const result = await pool.query(
        `INSERT INTO documents
          (tenant_id, category, document_type, file_name, storage_key, mime_type, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, file_name, storage_key, category, document_type, created_at`,
        [
          tenantId,
          category,
          documentType,
          fileName.trim(),
          storageKey,
          mimeType,
          user.sub,
        ],
      );

      res.status(201).json({ document: result.rows[0] });
    } catch (error) {
      console.error("Could not save document record:", error);
      res.status(500).json({ message: "Could not save the document details." });
    }
  },
);
router.get(
  "/:id/download-url",
  authenticate,
  authorize("ADMIN", "OWNER", "TENANT"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    try {
      const result = await pool.query(
        `SELECT file_name, storage_key, mime_type, uploaded_by
         FROM documents
         WHERE id = $1`,
        [req.params.id],
      );

      if (result.rows.length === 0) {
        res.status(404).json({ message: "Document not found." });
        return;
      }

      const document = result.rows[0];

      if (user.role !== "ADMIN" && document.uploaded_by !== user.sub) {
        res.status(403).json({ message: "You cannot access this document." });
        return;
      }

      const signedLink = await createLegalDocumentDownloadUrl(
        document.storage_key,
        document.file_name,
        document.mime_type,
      );

      res.json(signedLink);
    } catch (error) {
      console.error("Could not create document download link:", error);
      res.status(500).json({ message: "Could not open this document." });
    }
  },
);
// Export the router for use in the main application//
export default router;