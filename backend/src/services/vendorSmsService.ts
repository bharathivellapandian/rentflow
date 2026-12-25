import twilio from "twilio";

interface VendorMaintenanceSms {
  to: string;
  requestNumber: string;
  title: string;
  propertyName: string;
  unitNumber: string;
}

export async function sendVendorMaintenanceSms(
  request: VendorMaintenanceSms,
): Promise<void> {
  const body =
    `RentFlow ${request.requestNumber}: New maintenance request — ` +
    `${request.title} at ${request.propertyName}, Unit ${request.unitNumber}.`;
  const mode = (process.env.SMS_MODE || "twilio").trim().toLowerCase();

  if (mode === "log") {
    console.info(
      "[SMS development mode] Message recorded; Twilio was not called:",
      JSON.stringify(
        {
          to: request.to,
          requestNumber: request.requestNumber,
          body,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (mode !== "twilio") {
    throw new Error('Invalid SMS_MODE. Choose "log" or "twilio".');
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !from) {
    throw new Error(
      "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in backend/.env.",
    );
  }

  const client = twilio(accountSid, authToken);

  await client.messages.create({
    from,
    to: request.to,
    body,
  });
}
