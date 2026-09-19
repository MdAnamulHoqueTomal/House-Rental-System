import express from "express";

import { app } from "./src/app.js";
import { connectDatabase } from "./src/config/database.js";

await connectDatabase();

const vercelApp: ReturnType<typeof express> = app;

export default vercelApp;
