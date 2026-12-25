import { Router } from "express";
import { authenticate, type AuthenticatedRequest } from "../middleware/authenticate";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcrypt";
import { sendVendorInvitationEmail } from "../services/vendorInvitationEmailService";
import { authorize } from "../middleware/authorize";
import { pool } from "../config/database";

const router = Router();

router.get(
  "/overview",
  authenticate,
  authorize("ADMIN"),
  async (_req, res) => {
    try {
      const [
        userCount,
        users,
        propertyCount,
        properties,
        pendingDocumentCount,
        pendingDocuments,
      ] = await Promise.all([
        pool.query("SELECT COUNT(*)::int AS total FROM users"),
        pool.query(
          `SELECT id, name, email, UPPER(role) AS role, status, created_at
           FROM users
           ORDER BY created_at DESC
           LIMIT 5`,
        ),
        pool.query("SELECT COUNT(*)::int AS total FROM properties"),
        pool.query(
          `SELECT id, name, city, province_state, status, created_at
           FROM properties
           ORDER BY created_at DESC
           LIMIT 5`,
        ),
        pool.query(
          `SELECT COUNT(*)::int AS total
           FROM documents
           WHERE review_status = 'pending'`,
        ),
        pool.query(
          `SELECT d.id, d.file_name, d.category, d.created_at,
                  u.name AS uploaded_by
           FROM documents AS d
           LEFT JOIN users AS u ON u.id = d.uploaded_by
           WHERE d.review_status = 'pending'
           ORDER BY d.created_at DESC
           LIMIT 5`,
        ),
      ]);

      res.json({
        users: {
          total: userCount.rows[0].total,
          recent: users.rows,
        },
        properties: {
          total: propertyCount.rows[0].total,
          recent: properties.rows,
        },
        documents: {
          pendingTotal: pendingDocumentCount.rows[0].total,
          pending: pendingDocuments.rows,
        },
      });
    } catch (error) {
      console.error("Could not load admin overview:", error);
      res.status(500).json({ message: "Could not load admin overview." });
    }
  },
);
// Route to invite a new vendor via email using the Resend API //
router.post(
  "/vendors/invite",
  authenticate,
  authorize("ADMIN"),
  async (req, res) => {
    const body = req.body as {
      contactName?: unknown;
      companyName?: unknown;
      email?: unknown;
      phone?: unknown;
      serviceCategories?: unknown;
      serviceCities?: unknown;
    };

    const contactName =
      typeof body.contactName === "string" ? body.contactName.trim() : "";
    const companyName =
      typeof body.companyName === "string" ? body.companyName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone =
      typeof body.phone === "string" ? body.phone.trim() : "";

    const serviceCategories = Array.isArray(body.serviceCategories)
      ? body.serviceCategories
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

    const serviceCities = Array.isArray(body.serviceCities)
      ? body.serviceCities
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

    if (
      !contactName ||
      !companyName ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\+[1-9]\d{7,14}$/.test(phone) ||
      serviceCategories.length === 0 ||
      serviceCities.length === 0
    ) {
      res.status(400).json({
        message:
          "Enter the contact and company names, a valid email, a phone number in international format (such as +14155550123), at least one service, and at least one city.",
      });
      return;
    }

    const existingUser = await pool.query(
      "SELECT 1 FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [email],
    );

    if (existingUser.rows.length > 0) {
      res.status(409).json({ message: "An account with that email already exists." });
      return;
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const unusedPasswordHash = await bcrypt.hash(
      randomBytes(32).toString("hex"),
      12,
    );
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const userResult = await client.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, role, phone, status)
         VALUES ($1, $2, $3, 'vendor', $4, 'pending')
         RETURNING id`,
        [contactName, email, unusedPasswordHash, phone],
      );

      const userId = userResult.rows[0].id;

      await client.query(
        `INSERT INTO vendor_profiles
           (user_id, company_name, contact_name, phone_e164,
            service_categories, service_cities, sms_opt_in, status)
         VALUES ($1, $2, $3, $4, $5, $6, false, 'pending')`,
        [userId, companyName, contactName, phone, serviceCategories, serviceCities],
      );

      await client.query(
        `INSERT INTO vendor_invitations
           (user_id, token_hash, expires_at, created_by)
         VALUES ($1, $2, NOW() + INTERVAL '7 days', $3)`,
        [userId, tokenHash, (req as AuthenticatedRequest).user?.sub],
      );

      await sendVendorInvitationEmail(email, token);
      await client.query("COMMIT");

      res.status(201).json({ message: "Vendor invitation sent." });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Could not invite vendor:", error);
      res.status(500).json({ message: "Could not send the vendor invitation." });
    } finally {
      client.release();
    }
  },
);
export default router;