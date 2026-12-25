    import { Resend } from "resend";

    export async function sendMaintenanceRequestEmail(request: {
    title: string;
    description: string | null;
    priority: string;
    propertyName: string;
    unitNumber: string;
    submittedByRole: string;
    }): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const to = process.env.MAINTENANCE_NOTIFICATION_EMAIL;

    if (!apiKey || !from || !to) {
        throw new Error(
        "Set RESEND_API_KEY, RESEND_FROM_EMAIL, and MAINTENANCE_NOTIFICATION_EMAIL in backend/.env.",
        );
    }

    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
        from,
        to,
        subject: `RentFlow maintenance request: ${request.title}`,
        text: [
        `Submitted by: ${request.submittedByRole}`,
        `Property: ${request.propertyName}`,
        `Unit: ${request.unitNumber}`,
        `Priority: ${request.priority}`,
        `Request: ${request.title}`,
        `Details: ${request.description || "No additional details provided."}`,
        ].join("\n"),
    });

    if (error) {
        throw new Error(error.message);
    }
    }