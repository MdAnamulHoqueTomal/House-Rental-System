import { Router } from "express";

import { markRead, mine } from "../controllers/notification.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin } from "../middleware/require-origin.js";

export const notificationRouter = Router();

notificationRouter.get("/mine", authenticate, mine);
notificationRouter.post("/:notificationId/read", requireBrowserOrigin, authenticate, markRead);
