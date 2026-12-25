import { pool } from "../config/database";

export type ProfileRole = "ADMIN" | "OWNER" | "TENANT";

export interface EmergencyContactDetails {
  name: string;
  phone: string;
}

export interface VehicleDetails {
  make: string;
  model: string;
  licensePlate: string;
}

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: ProfileRole;
  phone: string | null;
  address: string | null;
  aadhaar_last4: string | null;
  emergency_contact: EmergencyContactDetails | null;
  vehicle_details: VehicleDetails | null;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: ProfileRole;
  phone: string | null;
  address: string | null;
  aadhaarLast4: string | null;
  emergencyContact: EmergencyContactDetails | null;
  vehicleDetails: VehicleDetails | null;
}

function formatProfile(row: ProfileRow): UserProfile {
  const isTenant = row.role === "TENANT";

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    address: row.address,
    aadhaarLast4: row.aadhaar_last4?.trim() || null,
    emergencyContact: isTenant ? row.emergency_contact : null,
    vehicleDetails: isTenant ? row.vehicle_details : null,
  };
}

export async function getUserProfile(
  userId: string,
): Promise<UserProfile | null> {
  const result = await pool.query<ProfileRow>(
    `
      SELECT
        u.id,
        u.name,
        u.email,
        UPPER(u.role) AS role,
        u.phone,
        u.address,
        u.aadhaar_last4,
        t.emergency_contact,
        t.vehicle_details
      FROM users AS u
      LEFT JOIN tenants AS t ON t.user_id = u.id
      WHERE u.id = $1
      LIMIT 1
    `,
    [userId],
  );

  const row = result.rows[0];
  return row ? formatProfile(row) : null;
}

export async function updateUserContactDetails(
  userId: string,
  phone: string,
  address: string,
  emergencyContact: EmergencyContactDetails,
  vehicleDetails: VehicleDetails,
): Promise<UserProfile | null> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query<ProfileRow>(
      `
        UPDATE users
        SET phone = $2,
            address = $3,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
          id,
          name,
          email,
          UPPER(role) AS role,
          phone,
          address,
          aadhaar_last4,
          NULL::jsonb AS emergency_contact,
          NULL::jsonb AS vehicle_details
      `,
      [userId, phone, address],
    );

    const user = result.rows[0];

    if (!user) {
      await client.query("ROLLBACK");
      return null;
    }

    if (user.role === "TENANT") {
      const tenantUpdate = await client.query(
        `
          UPDATE tenants
          SET emergency_contact = $2::jsonb,
              vehicle_details = $3::jsonb
          WHERE user_id = $1
        `,
        [
          userId,
          JSON.stringify(emergencyContact),
          JSON.stringify(vehicleDetails),
        ],
      );

      if (tenantUpdate.rowCount === 0) {
        throw new Error("Tenant profile not found.");
      }
    }

    await client.query("COMMIT");
    return getUserProfile(userId);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}