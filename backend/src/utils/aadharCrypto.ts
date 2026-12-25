import {
  createCipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";

function getMasterKey(): Buffer {
  const encodedKey = process.env.AADHAAR_ENCRYPTION_KEY?.trim();

  if (!encodedKey) {
    throw new Error("AADHAAR_ENCRYPTION_KEY is not configured.");
  }

  const key = Buffer.from(encodedKey, "base64");

  if (key.length !== 32 || key.toString("base64") !== encodedKey) {
    throw new Error(
      "AADHAAR_ENCRYPTION_KEY must be a base64-encoded 32-byte key."
    );
  }

  return key;
}

function deriveKey(purpose: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      getMasterKey(),
      Buffer.alloc(0),
      `rentflow:${purpose}:v1`,
      32
    )
  );
}

export function protectAadhaar(input: string) {
  const aadhaar = input.replace(/[\s-]/g, "");

  if (!/^\d{12}$/.test(aadhaar)) {
    throw new Error("Aadhaar must contain exactly 12 digits.");
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    deriveKey("aadhaar-encryption"),
    iv
  );

  cipher.setAAD(Buffer.from("rentflow:aadhaar:v1", "utf8"));

  const ciphertext = Buffer.concat([
    cipher.update(aadhaar, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  const fingerprint = createHmac(
    "sha256",
    deriveKey("aadhaar-fingerprint")
  )
    .update(aadhaar, "utf8")
    .digest("hex");

  return {
    ciphertext,
    iv,
    authTag,
    last4: aadhaar.slice(-4),
    fingerprint,
  };
}