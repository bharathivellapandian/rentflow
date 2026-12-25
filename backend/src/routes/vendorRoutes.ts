/* Vendor routes */
/* This file defines routes related to vendor actions */

import { Router } from "express";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { pool } from "../config/database";
import { createVendorEstimateUploadUrl } from "../services/s3Service";

const router = Router();

router.get(
  "/profile/sms-preference",
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    try {
      const result = await pool.query(
        `SELECT sms_opt_in
         FROM vendor_profiles
         WHERE user_id = $1 AND status = 'active'`,
        [user.sub],
      );

      if (result.rows.length === 0) {
        res.status(404).json({ message: "Vendor profile not found." });
        return;
      }

      res.json({ smsOptIn: result.rows[0].sms_opt_in });
    } catch (error) {
      console.error("Could not load vendor SMS preference:", error);
      res.status(500).json({ message: "Could not load SMS preference." });
    }
  },
);

router.patch(
  "/profile/sms-preference",
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const body = req.body as { smsOptIn?: unknown };

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (typeof body.smsOptIn !== "boolean") {
      res.status(400).json({ message: "Choose whether to receive SMS notifications." });
      return;
    }

    try {
      const result = await pool.query(
        `UPDATE vendor_profiles
         SET sms_opt_in = $2,
             sms_opt_in_at = CASE
               WHEN $2 THEN COALESCE(sms_opt_in_at, NOW())
               ELSE NULL
             END,
             updated_at = NOW()
         WHERE user_id = $1 AND status = 'active'
         RETURNING sms_opt_in`,
        [user.sub, body.smsOptIn],
      );

      if (result.rows.length === 0) {
        res.status(404).json({ message: "Vendor profile not found." });
        return;
      }

      res.json({ smsOptIn: result.rows[0].sms_opt_in });
    } catch (error) {
      console.error("Could not update vendor SMS preference:", error);
      res.status(500).json({ message: "Could not update SMS preference." });
    }
  },
);

router.get(
  "/requests",
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    try {
      const result = await pool.query(
        `SELECT
           a.id AS assignment_id,
           a.status AS assignment_status,
           a.offered_at,
           a.eta_at,
           a.vendor_response,
           r.id AS request_id,
           r.title,
           r.description,
           r.priority,
           r.status AS request_status,
           r.created_at,
           u.unit_number,
           p.name AS property_name,
           p.city
         FROM vendor_profiles AS vp
         JOIN maintenance_vendor_assignments AS a
           ON a.vendor_profile_id = vp.id
         JOIN maintenance_requests AS r
           ON r.id = a.maintenance_request_id
         JOIN units AS u ON u.id = r.unit_id
         JOIN properties AS p ON p.id = u.property_id
         WHERE vp.user_id = $1
           AND vp.status = 'active'
         ORDER BY a.offered_at DESC`,
        [user.sub],
      );

      res.json({ requests: result.rows });
    } catch (error) {
      console.error("Could not load vendor requests:", error);
      res.status(500).json({ message: "Could not load vendor requests." });
    }
  },
);
router.patch(
  "/requests/:assignmentId/response",
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const { assignmentId } = req.params;
    const body = req.body as {
      status?: unknown;
      etaAt?: unknown;
      response?: unknown;
    };

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignmentId)) {
      res.status(400).json({ message: "Invalid assignment ID." });
      return;
    }

    if (body.status !== "accepted" && body.status !== "declined") {
      res.status(400).json({ message: "Choose accepted or declined." });
      return;
    }

    const etaAt =
      typeof body.etaAt === "string" && body.etaAt.trim()
        ? new Date(body.etaAt)
        : null;

    if (etaAt && Number.isNaN(etaAt.getTime())) {
      res.status(400).json({ message: "Enter a valid ETA date and time." });
      return;
    }

    const response =
      typeof body.response === "string" ? body.response.trim() : "";

    if (response.length > 500) {
      res.status(400).json({ message: "The response must be 500 characters or fewer." });
      return;
    }

    try {
      const result = await pool.query(
        `UPDATE maintenance_vendor_assignments AS a
         SET status = $3,
             responded_at = NOW(),
             eta_at = $4,
             vendor_response = $5,
             updated_at = NOW()
         FROM vendor_profiles AS vp
         WHERE a.id = $1
           AND a.vendor_profile_id = vp.id
           AND vp.user_id = $2
           AND vp.status = 'active'
           AND a.status = 'offered'
         RETURNING a.id, a.status, a.eta_at, a.vendor_response`,
        [assignmentId, user.sub, body.status, etaAt, response || null],
      );

      if (result.rows.length === 0) {
        res.status(404).json({
          message: "Offered request not found for your vendor account.",
        });
        return;
      }

      res.json({ assignment: result.rows[0] });
    } catch (error) {
      console.error("Could not update vendor request response:", error);
      res.status(500).json({ message: "Could not update the request." });
    }
  },
);

router.post(
  "/requests/:assignmentId/estimate-upload-url",
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const { assignmentId } = req.params;
    const { contentType } = req.body as { contentType?: unknown };

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignmentId)) {
      res.status(400).json({ message: "Invalid assignment ID." });
      return;
    }

    if (typeof contentType !== "string") {
      res.status(400).json({ message: "Choose an estimate image." });
      return;
    }

    try {
      const assignment = await pool.query(
        `SELECT a.id
         FROM maintenance_vendor_assignments AS a
         JOIN vendor_profiles AS vp ON vp.id = a.vendor_profile_id
         WHERE a.id = $1
           AND vp.user_id = $2
           AND vp.status = 'active'
           AND a.status = 'accepted'`,
        [assignmentId, user.sub],
      );

      if (assignment.rows.length === 0) {
        res.status(404).json({
          message: "Accepted request not found for your vendor account.",
        });
        return;
      }

      const upload = await createVendorEstimateUploadUrl(contentType, assignmentId);
      res.json(upload);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Only JPEG, PNG, and WebP estimate images are allowed."
      ) {
        res.status(400).json({ message: error.message });
        return;
      }

      console.error("Could not create vendor estimate upload link:", error);
      res.status(500).json({ message: "Could not prepare the estimate image upload." });
    }
  },
); // Endpoint for creating vendor estimate upload URL//
router.post(
  "/requests/:assignmentId/estimates",
  
  authenticate,
  authorize("VENDOR"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const { assignmentId } = req.params;
    const body = req.body as {
      totalAmount?: unknown;
      laborAmount?: unknown;
      materialsAmount?: unknown;
      scopeOfWork?: unknown;
      exclusions?: unknown;
      proposedStartAt?: unknown;
      estimatedDurationHours?: unknown;
      validUntil?: unknown;
      estimateFile?: {
    fileName?: unknown;
    storageKey?: unknown;
    mimeType?: unknown;
  };
    };

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignmentId)) {
      res.status(400).json({ message: "Invalid assignment ID." });
      return;
    }

    const totalAmount = Number(body.totalAmount);
    const laborAmount =
      body.laborAmount == null || body.laborAmount === ""
        ? null
        : Number(body.laborAmount);
    const materialsAmount =
      body.materialsAmount == null || body.materialsAmount === ""
        ? null
        : Number(body.materialsAmount);
    const scopeOfWork =
      typeof body.scopeOfWork === "string" ? body.scopeOfWork.trim() : "";
    const exclusions =
      typeof body.exclusions === "string" ? body.exclusions.trim() : "";

    if (
      !Number.isFinite(totalAmount) ||
      totalAmount <= 0 ||
      (laborAmount !== null && (!Number.isFinite(laborAmount) || laborAmount < 0)) ||
      (materialsAmount !== null &&
        (!Number.isFinite(materialsAmount) || materialsAmount < 0)) ||
      !scopeOfWork ||
      scopeOfWork.length > 4000 ||
      exclusions.length > 2000
    ) {
      res.status(400).json({ message: "Enter a valid price and work description." });
      return;
    }

    const proposedStartAt =
      typeof body.proposedStartAt === "string" && body.proposedStartAt.trim()
        ? new Date(body.proposedStartAt)
        : null;

    if (proposedStartAt && Number.isNaN(proposedStartAt.getTime())) {
      res.status(400).json({ message: "Enter a valid proposed start date." });
      return;
    }

    const estimatedDurationHours =
      body.estimatedDurationHours == null || body.estimatedDurationHours === ""
        ? null
        : Number(body.estimatedDurationHours);

    if (
      estimatedDurationHours !== null &&
      (!Number.isInteger(estimatedDurationHours) || estimatedDurationHours <= 0)
    ) {
      res.status(400).json({ message: "Enter a valid duration in hours." });
      return;
    }

    const validUntil =
      typeof body.validUntil === "string" && body.validUntil.trim()
        ? body.validUntil.trim()
        : null;

    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
      res.status(400).json({ message: "Enter a valid estimate expiry date." });
      return;
    }
const estimateFile = body.estimateFile;

const allowedImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

if (
  !estimateFile ||
  typeof estimateFile.fileName !== "string" ||
  !estimateFile.fileName.trim() ||
  estimateFile.fileName.length > 255 ||
  typeof estimateFile.storageKey !== "string" ||
  !estimateFile.storageKey.startsWith(`vendor-estimates/${assignmentId}/`) ||
  typeof estimateFile.mimeType !== "string" ||
  !allowedImageTypes.has(estimateFile.mimeType)
) {
  res.status(400).json({ message: "Upload a valid JPEG, PNG, or WebP estimate image." });
  return;
} // Validate estimate image file //
    try {
      const result = await pool.query(
        `INSERT INTO vendor_estimates (
           assignment_id, total_amount, labor_amount, materials_amount,
           scope_of_work, exclusions, proposed_start_at,
           estimated_duration_hours, valid_until, status
         )
         SELECT
           a.id, $3, $4, $5, $6, $7, $8, $9, $10, 'submitted'
         FROM maintenance_vendor_assignments AS a
         JOIN vendor_profiles AS vp ON vp.id = a.vendor_profile_id
         WHERE a.id = $1
           AND vp.user_id = $2
           AND vp.status = 'active'
           AND a.status = 'accepted'
         RETURNING id, assignment_id, total_amount, labor_amount,
                   materials_amount, scope_of_work, exclusions,
                   proposed_start_at, estimated_duration_hours,
                   valid_until, status, submitted_at`,
        [
          assignmentId,
          user.sub,
          totalAmount,
          laborAmount,
          materialsAmount,
          scopeOfWork,
          exclusions || null,
          proposedStartAt,
          estimatedDurationHours,
          validUntil,
        ],
      );

      if (result.rows.length === 0) {
        res.status(404).json({
          message: "Accepted request not found for your vendor account.",
        });
        return;
      }
      await pool.query(
  `INSERT INTO vendor_estimate_files
     (estimate_id, uploaded_by, file_name, storage_key, mime_type)
   VALUES ($1, $2, $3, $4, $5)`,
  [
    result.rows[0].id,
    user.sub,
    estimateFile.fileName.trim(),
    estimateFile.storageKey,
    estimateFile.mimeType,
  ],
); // Insert vendor estimate file for the submitted estimate into the database //

      res.status(201).json({ estimate: result.rows[0] });
    } catch (error) {
      console.error("Could not save vendor estimate:", error);
      res.status(500).json({ message: "Could not save the estimate." });
    }
  },
);
export default router;