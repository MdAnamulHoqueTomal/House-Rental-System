import { UserModel } from "../src/models/User";
import { PlatformControlModel } from "../src/models/PlatformControl";
import { connectDatabase } from "../src/config/database";
import bcrypt from "bcryptjs";

/**
 * seed-admin.ts
 *
 * Development-only bootstrap for the singleton Super Admin. Ordinary Admins must
 * be invited through the Super Admin management workflow and start with no grants.
 */
async function seedAdmins() {
  try {
    if (process.env.NODE_ENV === "production") {
      throw new Error("The development identity seed is disabled in production.");
    }
    await connectDatabase();

    const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
    if (!superAdminEmail || !superAdminPassword || superAdminPassword.length < 12) {
      throw new Error("Set SEED_SUPER_ADMIN_EMAIL and a SEED_SUPER_ADMIN_PASSWORD of at least 12 characters.");
    }

    console.log("Connected to MongoDB. Bootstrapping the development Super Admin...");
    const passwordHash = await bcrypt.hash(superAdminPassword, 12);

    let superAdmin = await UserModel.findOne({ email: superAdminEmail });

    if (!superAdmin) {
      superAdmin = await UserModel.create({
        displayName: "Super Admin",
        email: superAdminEmail,
        passwordHash,
        role: "SUPER_ADMIN",
        emailVerifiedAt: new Date(),
        verificationStatus: "APPROVED",
        status: "ACTIVE",
      });
      console.log(`✅ Created Super Admin: ${superAdminEmail}`);
    } else {
      console.log(`ℹ️ Super Admin already exists: ${superAdminEmail}`);
    }

    // Ensure PlatformControl is set for this super admin
    const control = await PlatformControlModel.findOne({ _id: "platform-control" });
    if (!control) {
      await PlatformControlModel.create({
        _id: "platform-control",
        superAdminUserId: superAdmin._id,
        bootstrapCompletedAt: new Date(),
      });
      console.log(`✅ Created PlatformControl for Super Admin`);
    } else if (control.superAdminUserId.toString() !== superAdmin._id.toString()) {
      throw new Error("PlatformControl already points to a different Super Admin; refusing automatic reassignment.");
    }

    console.log("Bootstrap complete. Invite least-privilege Admins from /admin/manage-admins.");
    process.exit(0);
  } catch (error) {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  }
}

void seedAdmins();
