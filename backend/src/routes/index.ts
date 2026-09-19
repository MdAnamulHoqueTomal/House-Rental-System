import { Router } from "express";

import { getVersion } from "../controllers/health.controller.js";
import { authRouter } from "./auth.routes.js";
import { adminRouter } from "./admin.routes.js";
import { agentRouter } from "./agent.routes.js";
import { analyticsRouter } from "./analytics.routes.js";
import { dealRouter } from "./deal.routes.js";
import { dashboardRouter } from "./dashboard.routes.js";
import { healthRouter } from "./health.routes.js";
import { notificationRouter } from "./notification.routes.js";
import { propertyRouter } from "./property.routes.js";
import { reportRouter } from "./report.routes.js";
import { verificationRouter } from "./verification.routes.js";
import { uploadRouter } from "./upload.routes.js";
import { visitRouter } from "./visit.routes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.get("/version", getVersion);
apiRouter.use("/auth", authRouter);
apiRouter.use("/admin-management", adminRouter);
apiRouter.use("/agent-management", agentRouter);
apiRouter.use("/verification-cases", verificationRouter);
apiRouter.use("/properties", propertyRouter);
apiRouter.use("/uploads", uploadRouter);
apiRouter.use("/visits", visitRouter);
apiRouter.use("/deals", dealRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/super-admin/analytics", analyticsRouter);
apiRouter.use("/super-admin/reports", reportRouter);
