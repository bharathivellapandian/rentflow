import { Resend } from "resend";

export interface ContactEnquiry {
  firstName: string;
  lastName: string;
  contactNumber: string;
  notes: string;
}

export async function sendContactEnquiryEmail(enquiry: ContactEnquiry): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.CONTACT_NOTIFICATION_EMAIL;

  if (!apiKey || !from || !to) {
    throw new Error(
      "Set RESEND_API_KEY, RESEND_FROM_EMAIL, and CONTACT_NOTIFICATION_EMAIL in backend/.env.",
    );
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to,
    subject: `RentFlow website enquiry from ${enquiry.firstName} ${enquiry.lastName}`,
    text: [
      "A visitor submitted the RentFlow contact form.",
      `First name: ${enquiry.firstName}`,
      `Last name: ${enquiry.lastName}`,
      `Contact number: ${enquiry.contactNumber}`,
      `Notes: ${enquiry.notes || "None provided."}`,
    ].join("\n"),
  });

  if (error) {
    throw new Error(error.message);
  }
}
