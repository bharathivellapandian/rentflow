// Route to accept a vendor invitation and set a password for the vendor account //
// This route handles the acceptance of a vendor invitation and sets the password for the vendor account. //
// It verifies the invitation token, updates the vendor's password, and activates the vendor account. //

import { Router } from "express";
import { createHash } from "node:crypto";
import bcrypt from "bcrypt";
import { pool } from "../config/database";

const router = Router();

router.post("/accept", async (req, res) => {
  const body = req.body as {
  token?: unknown;
  password?: unknown;
  smsOptIn?: unknown;
};
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  const smsOptIn = body.smsOptIn === true;

  if (!/^[a-f0-9]{64}$/i.test(token) || password.length < 12 || password.length > 128) {
    res.status(400).json({
      message: "The invitation is invalid, or the password must be 12–128 characters.",
    });
    return;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const client = await pool.connect();
  let inTransaction = false;

  try {
    const passwordHash = await bcrypt.hash(password, 12);

    await client.query("BEGIN");
    inTransaction = true;

    const invitation = await client.query<{ user_id: string }>(
      `SELECT user_id
       FROM vendor_invitations
       WHERE token_hash = $1
         AND accepted_at IS NULL
         AND revoked_at IS NULL
         AND expires_at > NOW()
       FOR UPDATE`,
      [tokenHash],
    );

    if (invitation.rows.length === 0) {
      await client.query("ROLLBACK");
      inTransaction = false;
      res.status(400).json({ message: "This invitation is invalid or expired." });
      return;
    }

    const userId = invitation.rows[0].user_id;

    const user = await client.query(
      `UPDATE users
       SET password_hash = $2, status = 'active', updated_at = NOW()
       WHERE id = $1
         AND LOWER(role) = 'vendor'
         AND LOWER(status) = 'pending'
       RETURNING id`,
      [userId, passwordHash],
    );

    if (user.rows.length === 0) {
      await client.query("ROLLBACK");
      inTransaction = false;
      res.status(400).json({ message: "This vendor invitation cannot be activated." });
      return;
    }

  const profile = await client.query(
  `UPDATE vendor_profiles
   SET status = 'active',
       sms_opt_in = $2,
       sms_opt_in_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
       updated_at = NOW()
   WHERE user_id = $1
   RETURNING id`,
  [userId, smsOptIn],
);

    if (profile.rows.length === 0) {
      await client.query("ROLLBACK");
      inTransaction = false;
      res.status(400).json({ message: "Vendor profile was not found." });
      return;
    }

    await client.query(
      `UPDATE vendor_invitations
       SET accepted_at = NOW()
       WHERE token_hash = $1`,
      [tokenHash],
    );

    await client.query("COMMIT");
    inTransaction = false;
    res.status(200).json({ message: "Vendor account activated. You can now sign in." });
  } catch (error) {
    if (inTransaction) await client.query("ROLLBACK");
    console.error("Could not activate vendor invitation:", error);
    res.status(500).json({ message: "Could not activate the vendor account." });
  } finally {
    client.release();
  }
});

export default router;