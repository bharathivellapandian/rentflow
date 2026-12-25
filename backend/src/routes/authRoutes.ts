import { Router } from "express";
import rateLimit from "express-rate-limit";
import { login, register } from "../controllers/authController";
import { authenticate } from "../middleware/authenticate"; /* middleware to authenticate the user */
import {
  getMyProfile,
  updateMyProfile,
} from "../controllers/profileController";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post(
  "/login",
  loginLimiter,
  login
);

router.post(
  "/register",
  registerLimiter,
  register
);
router.get("/profile", authenticate, getMyProfile); /* load the authenticated users's profile */
router.patch("/profile", authenticate, updateMyProfile);
export default router;