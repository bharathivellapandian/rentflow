// create and send vendor invition email  using RESEND API//
// recipient email and token are passed to this service to send the invitation email //
// It constructs the invitation URL and sends it via email using the Resend API.//

import { Resend } from "resend";

export async function sendVendorInvitationEmail(
  recipient: string,
  token: string,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const portalUrl = process.env.VENDOR_PORTAL_URL;

  if (!apiKey || !from || !portalUrl) {
    throw new Error(
      "Set RESEND_API_KEY, RESEND_FROM_EMAIL, and VENDOR_PORTAL_URL in backend/.env.",
    );
  }

  const inviteUrl = new URL(
    `/vendor-setup.html?token=${encodeURIComponent(token)}`,
    portalUrl,
  ).toString();

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to: recipient,
    subject: "Complete your RentFlow vendor setup",
    text: [
      "You have been invited to join RentFlow as a vendor.",
      "Use this one-time link to set up your account:",
      inviteUrl,
      "If you weren't expecting this invitation, you can ignore this email.",
    ].join("\n\n"),
  });

  if (error) {
    throw new Error(error.message);
  }
}