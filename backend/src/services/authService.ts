import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../config/database";
import { protectAadhaar } from "../utils/aadharCrypto"; /* for Aadhar encryption for tenants */
export type UserRole = "ADMIN" | "OWNER" | "TENANT" | "VENDOR";

interface DatabaseUser {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  status: string;
}

export interface AuthenticatedUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
}

export interface LoginResult {
  token: string;
  user: AuthenticatedUser;
}

export async function loginUser(
  email: string,
  password: string
): Promise<LoginResult | null> {
  const normalizedEmail = email.trim().toLowerCase();

  const result = await pool.query<DatabaseUser>(
    `
      SELECT
        id,
        name,
        email,
        password_hash,
        UPPER(role) AS role,
        status
      FROM users
      WHERE LOWER(email) = $1
      LIMIT 1
    `,
    [normalizedEmail]
  );

  const user = result.rows[0];

  if (!user || user.status.toLowerCase() !== "active") {
    return null;
  }

  const validPassword = await bcrypt.compare(password, user.password_hash);

  if (!validPassword) {
    return null;
  }

  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }

  const token = jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    secret,
    {
      expiresIn: "1h",
      issuer: "rentflow-api",
      audience: "rentflow-web",
    }
  );

  const nameParts = user.name.trim().split(/\s+/);

  return {
    token,
    user: {
      id: user.id,
      firstName: nameParts[0] ?? "",
      lastName: nameParts.slice(1).join(" "),
      email: user.email,
      role: user.role,
    },
  };
}
export type SignupRole = "OWNER" | "TENANT";

/* Registration input for new schema with Aadhar card and phone number */
export interface SignupInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: SignupRole;
  phone: string;
  aadhaar?: string;
}

/* Registration input for old schema without Aadhar card and phone number
export interface SignupInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: SignupRole;
}
  */

export async function registerUser(
  input: SignupInput
): Promise<LoginResult> {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  
  const email = input.email.trim().toLowerCase();
  const name = `${input.firstName.trim()} ${input.lastName.trim()}`;
  const passwordHash = await bcrypt.hash(input.password, 12); 
const aadhaarData =
  input.role === "TENANT"
    ? protectAadhaar(input.aadhaar ?? "")
    : null;

const client = await pool.connect();

   try {
    await client.query("BEGIN");

    const result = await client.query<{ id: string }>(
      `
  INSERT INTO users (
      name, email,password_hash,role,phone,aadhaar_ciphertext,aadhaar_iv,aadhaar_auth_tag,aadhaar_last4,aadhaar_fingerprint
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING id
  `,
  [
    name,email,passwordHash,input.role.toLowerCase(),input.phone.trim(),
    aadhaarData?.ciphertext ?? null,
    aadhaarData?.iv ?? null,
    aadhaarData?.authTag ?? null,
    aadhaarData?.last4 ?? null,
    aadhaarData?.fingerprint ?? null,
  ]
);

  /* Old schema without Aadhar and phone number        INSERT INTO users (name, email, password_hash, role)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      `,
      [name, email, passwordHash, input.role.toLowerCase()]
    );
    */
   const userId = result.rows[0].id;

    if (input.role === "OWNER") {
      await client.query(
        "INSERT INTO owners (user_id) VALUES ($1)",
        [userId]
      );
    } else {
      await client.query(
        "INSERT INTO tenants (user_id) VALUES ($1)",
        [userId]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const loginResult = await loginUser(email, input.password);

  if (!loginResult) {
    throw new Error("Account created, but sign-in failed.");
  }

  return loginResult;
}