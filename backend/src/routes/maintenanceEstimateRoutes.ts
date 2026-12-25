// Routes for handling maintenance estimates for maintenance requests //

import { Router } from "express";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { pool } from "../config/database";
import { createVendorEstimateDownloadUrl } from "../services/s3Service";

const router = Router();

router.get(
  "/:requestId/estimates",
  authenticate,
  authorize("ADMIN", "OWNER"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const { requestId } = req.params;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
      res.status(400).json({ message: "Invalid maintenance request ID." });
      return;
    }

    try {
      const access = await pool.query(
        `SELECT r.id
         FROM maintenance_requests AS r
         JOIN units AS un ON un.id = r.unit_id
         JOIN properties AS p ON p.id = un.property_id
         LEFT JOIN owners AS o
           ON o.id = p.owner_id AND o.user_id = $2
         WHERE r.id = $1
           AND ($3 = 'ADMIN' OR o.user_id = $2)`,
        [requestId, user.sub, user.role],
      );

      if (access.rows.length === 0) {
        res.status(404).json({ message: "Request not found or not accessible." });
        return;
      }

      const result = await pool.query(
        `SELECT
           e.id,
           e.assignment_id,
           e.total_amount,
           e.labor_amount,
           e.materials_amount,
           e.currency,
           e.scope_of_work,
           e.exclusions,
           e.proposed_start_at,
           e.estimated_duration_hours,
           e.valid_until,
           e.status,
           e.submitted_at,
           vp.company_name,
vp.contact_name,
COALESCE(
  (
    SELECT json_agg(
      json_build_object(
        'id', f.id,
        'fileName', f.file_name,
        'mimeType', f.mime_type
      )
      ORDER BY f.created_at DESC
    )
    FROM vendor_estimate_files AS f
    WHERE f.estimate_id = e.id
  ),
  '[]'::json
) AS files
         FROM vendor_estimates AS e
         JOIN maintenance_vendor_assignments AS a
           ON a.id = e.assignment_id
         JOIN vendor_profiles AS vp
           ON vp.id = a.vendor_profile_id
         WHERE a.maintenance_request_id = $1
         ORDER BY e.submitted_at DESC`,
        [requestId],
      );

      res.json({ estimates: result.rows });
    } catch (error) {
      console.error("Could not load maintenance estimates:", error);
      res.status(500).json({ message: "Could not load estimates." });
    }
  },
);
router.get(
  "/files/:fileId/download-url",
  authenticate,
  authorize("ADMIN", "OWNER"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;
    const { fileId } = req.params;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fileId)) {
      res.status(400).json({ message: "Invalid estimate file ID." });
      return;
    }

    try {
      const result = await pool.query(
        `SELECT f.file_name, f.storage_key, f.mime_type
         FROM vendor_estimate_files AS f
         JOIN vendor_estimates AS e ON e.id = f.estimate_id
         JOIN maintenance_vendor_assignments AS a ON a.id = e.assignment_id
         JOIN maintenance_requests AS r ON r.id = a.maintenance_request_id
         JOIN units AS un ON un.id = r.unit_id
         JOIN properties AS p ON p.id = un.property_id
         LEFT JOIN owners AS o
           ON o.id = p.owner_id AND o.user_id = $2
         WHERE f.id = $1
           AND ($3 = 'ADMIN' OR o.user_id = $2)`,
        [fileId, user.sub, user.role],
      );

      if (result.rows.length === 0) {
        res.status(404).json({ message: "Estimate image not found or not accessible." });
        return;
      }

      const file = result.rows[0];
      const link = await createVendorEstimateDownloadUrl(
        file.storage_key,
        file.file_name,
        file.mime_type,
      );

      res.json(link);
    } catch (error) {
      console.error("Could not create estimate image download link:", error);
      res.status(500).json({ message: "Could not open the estimate image." });
    }
  },
); // End of vendor estimate file download URL temporary route, it check for authentication and authorization befor setting temp URL //
export default router;