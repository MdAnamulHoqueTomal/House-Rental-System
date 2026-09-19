import { v2 as cloudinary } from "cloudinary";

import { env, type BackendEnv } from "./env.js";

let configured = false;

export function getCloudinaryClient(config: BackendEnv = env) {
  if (!config.cloudinaryCloudName || !config.cloudinaryApiKey || !config.cloudinaryApiSecret) {
    throw new Error("Cloudinary credentials are required to create a Cloudinary client.");
  }

  if (!configured) {
    cloudinary.config({
      api_key: config.cloudinaryApiKey,
      api_secret: config.cloudinaryApiSecret,
      cloud_name: config.cloudinaryCloudName,
    });
    configured = true;
  }

  return cloudinary;
}
