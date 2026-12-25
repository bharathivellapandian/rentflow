import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";

import authRoutes from "./routes/authRoutes";
import propertyRoutes from "./routes/propertyRoutes";
import documentRoutes from "./routes/documentRoutes"; // import document routes from bucket
import maintenanceRoutes from "./routes/maintenanceRoutes"; // import maintenence request route
import adminRoutes from "./routes/adminRoutes"; //import admit route
import contactRoutes from "./routes/contactRoutes";

import maintenanceEstimateRoutes from "./routes/maintenanceEstimateRoutes"; // import maintanence estimate routes //
import vendorRoutes from "./routes/vendorRoutes"; // import vendor routes for vendor actions //
import vendorInvitationRoutes from "./routes/vendorInvitationRoutes"; // import vendor invitation routes//
import {
  testDatabaseConnection
} from "./config/database";

dotenv.config();

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  })
);

app.use(express.json({
  limit: "1mb",
}));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "UP",
    service: "RentFlow API",
  });
});

app.use(
  "/api/auth",
  authRoutes
);

app.use(
  "/api/properties",
  propertyRoutes
);
app.use("/api/vendor-invitations", vendorInvitationRoutes); // add vendor invitition route//
app.use("/api/documents", documentRoutes);  // add document in s3 bucket//
app.use("/api/maintenance", maintenanceRoutes); // add maintenance request route //
app.use("/api/admin", adminRoutes); // add admin route//
app.use("/api/contact", contactRoutes);
app.use("/api/vendor", vendorRoutes); // add vendor routes for vendor actions //
app.use("/api/maintenance", maintenanceEstimateRoutes); // add maintenance estimate routes //
console.log("Documents route mounted");
const port = Number(process.env.PORT ?? 5000);

async function startServer() {
  await testDatabaseConnection();

  app.listen(port, () => {
    console.log(
      `RentFlow API running on port ${port}`
    );
  });
}

startServer().catch((error) => {
  console.error(
    "Failed to start RentFlow API:",
    error
  );

  process.exit(1);
});
