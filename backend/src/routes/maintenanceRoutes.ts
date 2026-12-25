import { Router } from "express";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { pool } from "../config/database";
import { sendMaintenanceRequestEmail } from "../services/maintenanceEmailService";
import { sendVendorMaintenanceSms } from "../services/vendorSmsService"; // vendr SMS service//

const router = Router();

// List only the requests this signed-in role is allowed to see.
router.get(
  "/",
  authenticate,
  authorize("ADMIN", "OWNER", "TENANT"),
  async (req, res) => {
    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    try {
      let result;

      if (user.role === "TENANT") {
        const tenant = await pool.query(
          "SELECT id FROM tenants WHERE user_id = $1",
          [user.sub],
        );

        if (tenant.rows.length === 0) {
          res.status(404).json({ message: "Tenant profile not found." });
          return;
        }

        result = await pool.query(
          `SELECT mr.id, mr.title, mr.description, mr.contact_phone, mr.priority, mr.status,
                  mr.assigned_to, mr.created_at, u.unit_number,
                  p.name AS property_name
           FROM maintenance_requests AS mr
           JOIN units AS u ON u.id = mr.unit_id
           JOIN properties AS p ON p.id = u.property_id
           WHERE mr.tenant_id = $1
           ORDER BY mr.created_at DESC`,
          [tenant.rows[0].id],
        );
      } else if (user.role === "OWNER") {
        result = await pool.query(
          `SELECT mr.id, mr.title, mr.description, mr.contact_phone, mr.priority, mr.status,
                  mr.assigned_to, mr.created_at, u.unit_number,
                  p.name AS property_name
           FROM maintenance_requests AS mr
           JOIN units AS u ON u.id = mr.unit_id
           JOIN properties AS p ON p.id = u.property_id
           JOIN owners AS o ON o.id = p.owner_id
           WHERE o.user_id = $1
           ORDER BY mr.created_at DESC`,
          [user.sub],
        );
      } else {
        result = await pool.query(
          `SELECT mr.id, mr.title, mr.description, mr.contact_phone, mr.priority, mr.status,
                  mr.assigned_to, mr.created_at, u.unit_number,
                  p.name AS property_name
           FROM maintenance_requests AS mr
           JOIN units AS u ON u.id = mr.unit_id
           JOIN properties AS p ON p.id = u.property_id
           ORDER BY mr.created_at DESC`,
        );
      }

      res.json({ requests: result.rows });
    } catch (error) {
      console.error("Could not load maintenance requests:", error);
      res.status(500).json({ message: "Could not load maintenance requests." });
    }
  },
);

// Only admins can change request status.
router.patch(
  "/:id/status",
  authenticate,
  authorize("ADMIN"),
  async (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status?: unknown };
    const allowedStatuses = new Set(["open", "in_progress", "resolved"]);

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      res.status(400).json({ message: "Invalid maintenance request ID." });
      return;
    }

    if (typeof status !== "string" || !allowedStatuses.has(status)) {
      res.status(400).json({ message: "Choose a valid maintenance status." });
      return;
    }

    try {
      const result = await pool.query(
        `UPDATE maintenance_requests
         SET status = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING id, status`,
        [id, status],
      );

      if (result.rows.length === 0) {
        res.status(404).json({ message: "Maintenance request not found." });
        return;
      }

      res.json({ request: result.rows[0] });
    } catch (error) {
      console.error("Could not update maintenance status:", error);
      res.status(500).json({ message: "Could not update maintenance status." });
    }
  },
);

// Tenants submit for their active lease; owners submit for a unit they own.
  router.post(
    "/",
    authenticate,
    authorize("TENANT", "OWNER"),
    async (req, res) => {
      const user = (req as AuthenticatedRequest).user;

      if (!user) {
        res.status(401).json({ message: "Authentication required." });
        return;
      }

      const body = req.body as {
        title?: unknown;
        request_title?: unknown;
        contact_phone?: unknown;
        property_unit?: unknown;
        description?: unknown;
        category?: unknown;
        priority?: unknown;
      };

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
      const allowedPriorities = new Set(["low", "medium", "high", "urgent"]);

      if (!allowedPriorities.has(priorityValue)) {
        res.status(400).json({ message: "Choose a valid request priority." });
        return;
      }
      const contactPhone =
        typeof body.contact_phone === "string" ? body.contact_phone.trim() : "";

      if (contactPhone && !/^\+[1-9]\d{7,14}$/.test(contactPhone)) {
        res.status(400).json({
          message: "Enter the contact number in international format, such as +14125550123.",
        });
        return;
      }

const category =
  typeof body.category === "string" ? body.category.trim() : "";
      const descriptionParts: string[] = [];

      if (typeof body.category === "string" && body.category.trim()) {
        descriptionParts.push(`Category: ${body.category.trim()}`);
      }

      if (typeof body.description === "string" && body.description.trim()) {
        descriptionParts.push(body.description.trim());
      }

      const description = descriptionParts.join("\n\n") || null;

      try {
        let tenantId: string | null = null;
        let unitId: string;
        let propertyName: string;
        let unitNumber: string;
        let propertyCity: string;

        if (user.role === "TENANT") {
          const leaseResult = await pool.query(
            `SELECT t.id AS tenant_id, l.unit_id,
                    p.name AS property_name, p.city AS property_city,u.unit_number
            FROM tenants AS t
            JOIN leases AS l ON l.tenant_id = t.id
            JOIN units AS u ON u.id = l.unit_id
            JOIN properties AS p ON p.id = u.property_id
            WHERE t.user_id = $1
              AND LOWER(l.status) = 'active'
            ORDER BY l.start_date DESC
            LIMIT 1`,
            [user.sub],
          );

          if (leaseResult.rows.length === 0) {
            res.status(400).json({
              message: "No active lease and unit were found for this tenant.",
            });
            return;
          }

          tenantId = leaseResult.rows[0].tenant_id;
          unitId = leaseResult.rows[0].unit_id;
          propertyName = leaseResult.rows[0].property_name;
          propertyCity = leaseResult.rows[0].property_city;
          unitNumber = leaseResult.rows[0].unit_number;
        } else {
          const propertyUnit =
            typeof body.property_unit === "string"
              ? body.property_unit.trim()
              : "";
          const separator = propertyUnit.lastIndexOf("·");

          if (separator < 1) {
            res.status(400).json({
              message: "Enter the property and unit as: Property name · Unit number.",
            });
            return;
          }

          propertyName = propertyUnit.slice(0, separator).trim();
          unitNumber = propertyUnit.slice(separator + 1).trim();

          const unitResult = await pool.query(
            `SELECT u.id AS unit_id, p.name AS property_name, u.unit_number
            FROM owners AS o
            JOIN properties AS p ON p.owner_id = o.id
            JOIN units AS u ON u.property_id = p.id
            WHERE o.user_id = $1
              AND p.name = $2
              AND u.unit_number = $3
            LIMIT 1`,
            [user.sub, propertyName, unitNumber],
          );

          if (unitResult.rows.length === 0) {
            res.status(404).json({
              message: "That property or unit was not found under your owner account.",
            });
            return;
          }

          unitId = unitResult.rows[0].unit_id;
          propertyName = unitResult.rows[0].property_name;
          unitNumber = unitResult.rows[0].unit_number;
        }

        const savedResult = await pool.query(
          `INSERT INTO maintenance_requests
            (unit_id, tenant_id, title, description, priority, contact_phone)
          VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, unit_id, tenant_id, title, description, contact_phone,
                   priority, status, assigned_to, created_at`,
        [unitId, tenantId, title, description, priorityValue, contactPhone || null],
      );
      // Assign vendors based on category and property city//
const savedRequest = savedResult.rows[0];
const requestNumber =
  `SR-${savedRequest.id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;

if (category && propertyCity) {
  try {
    const matchedVendors = await pool.query<{
      id: string;
      company_name: string;
      phone_e164: string;
    }>(
      `SELECT vp.id, vp.company_name, vp.phone_e164
       FROM vendor_profiles AS vp
       WHERE LOWER(vp.status) = 'active'
         AND vp.sms_opt_in = TRUE
         AND vp.phone_e164 IS NOT NULL
         AND EXISTS (
           SELECT 1
           FROM unnest(COALESCE(vp.service_categories, ARRAY[]::text[])) AS service(value)
           WHERE LOWER(TRIM(service.value)) = LOWER($1)
         )
         AND EXISTS (
           SELECT 1
           FROM unnest(COALESCE(vp.service_cities, ARRAY[]::text[])) AS city(value)
           WHERE LOWER(TRIM(city.value)) = LOWER($2)
         )`,
      [category, propertyCity],
    );

    for (const vendor of matchedVendors.rows) {
      await pool.query(
        `INSERT INTO maintenance_vendor_assignments
           (maintenance_request_id, vendor_profile_id, status)
         VALUES ($1, $2, 'offered')`,
        [savedRequest.id, vendor.id],
      );

      try {
        await sendVendorMaintenanceSms({
          to: vendor.phone_e164,
          requestNumber,
          title,
          propertyName,
          unitNumber,
        });
      } catch (smsError) {
        console.error(
          `Request ${requestNumber} was assigned to ${vendor.company_name}, but SMS failed:`,
          smsError,
        );
      }
    }
  } catch (vendorError) {
    console.error(
      `Request ${requestNumber} was saved, but vendor matching or assignment failed:`,
      vendorError,
    );
  }
}
      try {
        await sendMaintenanceRequestEmail({
          title,
          description,
          priority: priorityValue,
          propertyName,
          unitNumber,
          submittedByRole: user.role,
        });
      } catch (emailError) {
        console.error(
          "Maintenance request saved, but notification email failed:",
          emailError,
        );
      }

      res.status(201).json({ request: savedResult.rows[0] });
    } catch (error) {
      console.error("Could not save maintenance request:", error);
      res.status(500).json({ message: "Could not save maintenance request." });
    }
  },
);

export default router;
