/*Controller to load the profile and update the contact details of the authenticated user */

import { Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest } from "../middleware/authenticate";
import {
  getUserProfile,
  updateUserContactDetails,
} from "../services/profileService";

  const contactDetailsSchema = z.object({
  phone: z.string().trim().min(7).max(20),
  address: z.string().trim().min(1).max(500),
  emergencyContact: z
    .object({
      name: z.string().trim().max(150),
      phone: z.string().trim().max(20),
    })
    .optional(),
  vehicleDetails: z
    .object({
      make: z.string().trim().max(100),
      model: z.string().trim().max(100),
      licensePlate: z.string().trim().max(30),
    })
    .optional(),
});

export async function getMyProfile(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const userId = req.user?.sub;

  if (!userId) {
    res.status(401).json({ message: "Authentication required." });
    return;
  }

  try {
    const user = await getUserProfile(userId);

    if (!user) {
      res.status(404).json({ message: "Profile not found." });
      return;
    }

    res.status(200).json({ user });
  } catch {
    console.error("Unable to update profile:", error);
    res.status(500).json({ message: "Unable to load your profile." });
  }
}

export async function updateMyProfile(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const userId = req.user?.sub;

  if (!userId) {
    res.status(401).json({ message: "Authentication required." });
    return;
  }

  const validation = contactDetailsSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      message: "Enter a valid contact number and address.",
    });
    return;
  }

  try {
    const user = await updateUserContactDetails(
  userId,
  validation.data.phone,
  validation.data.address,
  validation.data.emergencyContact ?? { name: "", phone: "" },
  validation.data.vehicleDetails ?? {
    make: "",
    model: "",
    licensePlate: "",
  },
);
    if (!user) {
      res.status(404).json({ message: "Profile not found." });
      return;
    }

    res.status(200).json({ user });
  } catch (error) {
  console.error("Unable to update profile:", error);
  res.status(500).json({ message: "Unable to update your profile." });
}
}