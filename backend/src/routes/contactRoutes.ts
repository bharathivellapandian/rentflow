import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  sendContactEnquiryEmail,
  type ContactEnquiry,
} from "../services/contactEmailService";

const router = Router();

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post("/", contactLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object"
    ? (req.body as Partial<Record<keyof ContactEnquiry, unknown>>)
    : {};
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const contactNumber =
    typeof body.contactNumber === "string" ? body.contactNumber.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";

  if (
    !firstName || firstName.length > 75 ||
    !lastName || lastName.length > 75 ||
    contactNumber.length < 7 || contactNumber.length > 25 ||
    notes.length > 2000
  ) {
    res.status(400).json({ message: "Please check the contact form fields and try again." });
    return;
  }

  try {
    await sendContactEnquiryEmail({ firstName, lastName, contactNumber, notes });
    res.status(200).json({ message: "Your enquiry was sent successfully." });
  } catch (error) {
    console.error("Could not send website contact enquiry:", error);
    res.status(502).json({ message: "We could not send your enquiry. Please try again later." });
  }
});

export default router;
