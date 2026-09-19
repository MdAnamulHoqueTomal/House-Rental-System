import { Router } from "express";

import { exportPdf, list } from "../controllers/report.controller.js";
import { authenticate, requireSuperAdmin } from "../middleware/authenticate.js";
import { validateQuery } from "../middleware/validate.js";
import { reportExportQuerySchema, reportListQuerySchema } from "../validators/report.validator.js";

/** Super Admin filterable reports and PDF export — Super Admin only. */
export const reportRouter = Router();
reportRouter.get("/", authenticate, requireSuperAdmin, validateQuery(reportListQuerySchema), list);
reportRouter.get("/export", authenticate, requireSuperAdmin, validateQuery(reportExportQuerySchema), exportPdf);
