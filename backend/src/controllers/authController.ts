import { Request, Response } from "express";
import { z } from "zod";
import { loginUser, registerUser } from "../services/authService";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(8)
    .max(128),
});

/* schema for signup with Aadhaar card and phone number */
const signupSchema = z
  .object({
    firstName: z.string().trim().min(1).max(75),
    lastName: z.string().trim().min(1).max(75),
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
    role: z.enum(["OWNER", "TENANT"]),
    phone: z.string().trim().min(7).max(20),
    aadhaar: z.string().optional(),
  })
  .superRefine((data, context) => {
    if (data.role === "TENANT") {
      const digits = data.aadhaar?.replace(/[\s-]/g, "") ?? "";

      if (!/^\d{12}$/.test(digits)) {
        context.addIssue({
          code: "custom",
          path: ["aadhaar"],
          message: "Enter a 12-digit Aadhaar number.",
        });
      }
    }
  });

/* shema for signup with old fields  
const signupSchema = z.object({
  firstName: z.string().trim().min(1).max(75),
  lastName: z.string().trim().min(1).max(75),
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
  role: z.enum(["OWNER", "TENANT"]),
});
* old shema for signup without aadhar card and phone number */

export async function login(
  req: Request,
  res: Response
): Promise<void> {

  const validation = loginSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      message: "Invalid login request.",
    });

    return;
  }

  try {
    const result = await loginUser(
      validation.data.email,
      validation.data.password
    );

    if (!result) {
      // Intentionally generic.
      res.status(401).json({
        message: "Invalid email or password.",
      });

      return;
    }

    res.status(200).json(result);

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      message: "Unable to process login.",
    });
  }
}
export async function register(
  req: Request,
  res: Response
): Promise<void> {

    const validation = signupSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      message: "Check your signup details and try again.",
    });
    return;
  }

  try {
    const result = await registerUser(validation.data);
    res.status(201).json(result);
  } catch (error) {
    const databaseError = error as {
  code?: string;
  constraint?: string;
};

if (databaseError.code === "23505") {
  const message =
    databaseError.constraint === "users_aadhaar_fingerprint_uq"
      ? "Some tenant signup details are already registered."
      : "An account with this email already exists.";

  res.status(409).json({ message });
  return;
}
   /* replacing this if block with another to check for unique email constraint 
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      res.status(409).json({
        message: "An account with this email already exists.",
      });
      return;
    }
*/
    console.error("Signup error:", error);
    res.status(500).json({
      message: "Unable to create the account right now.",
    });
  }
}