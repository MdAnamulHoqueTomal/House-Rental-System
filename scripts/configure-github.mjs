import { execFileSync } from "node:child_process";

const repository = process.env.GITHUB_REPOSITORY ?? "KhalidTheCoder/property-rental-platform";

function gh(args, input) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    input,
    stdio: ["pipe", "pipe", "inherit"],
  }).trim();
}

gh(["auth", "status"]);

const labels = [
  ["phase", "1D76DB", "Roadmap phase tracking"],
  ["backend", "D73A4A", "Express API and backend application"],
  ["frontend", "0E8A16", "React frontend application"],
  ["contracts", "5319E7", "Shared API contracts and schemas"],
  ["security", "B60205", "Security-sensitive work"],
  ["blocked", "000000", "Blocked by a named dependency"],
  ["release", "FBCA04", "Release and deployment work"],
];

for (const [name, color, description] of labels) {
  gh(["label", "create", name, "--repo", repository, "--color", color, "--description", description, "--force"]);
}

gh([
  "repo",
  "edit",
  repository,
  "--enable-issues=true",
  "--delete-branch-on-merge",
  "--enable-merge-commit=false",
  "--enable-rebase-merge=false",
  "--enable-squash-merge=true",
]);

const existingIssues = new Set(
  JSON.parse(gh(["issue", "list", "--repo", repository, "--state", "all", "--limit", "100", "--json", "title"])).map(
    (issue) => issue.title,
  ),
);

const phases = [
  ["Phase 0", "Readiness and Project Controls", "None"],
  ["Phase 1", "Monorepo and MVC Foundation", "Phase 0"],
  ["Phase 2", "Shared Contracts and Backend Platform", "Phase 1"],
  ["Phase 3", "Database Models, Repositories, and Indexes", "Phase 2"],
  ["Phase 4", "Authentication and Authorization End to End", "Phase 3"],
  ["Phase 5", "Property API, Quotas, Search, and Uploads", "Phase 4"],
  ["Phase 6", "Property Frontend and Public Search", "Phase 5"],
  ["Phase 7", "Applications and Atomic Decisions", "Phase 6"],
  ["Phase 8", "Stripe Subscriptions and Entitlements", "Phase 7"],
  ["Phase 9", "Notifications, Email, Administration, and Audit", "Phase 8"],
  ["Phase 10", "Documentation, CI, Security, Accessibility, and E2E", "Phase 9"],
  ["Phase 11", "Stable Preview Deployment and Acceptance", "Phase 10"],
  ["Phase 12", "Production Release and Operations", "Phase 11"],
];

for (const [phase, name, dependency] of phases) {
  const title = `${phase}: ${name}`;
  if (existingIssues.has(title)) continue;

  const phaseNumber = phase.replace("Phase ", "");
  const body = [
    `## Objective`,
    ``,
    `Deliver **${name}** exactly as specified in \`PROJECT_ROADMAP.md\`.`,
    ``,
    `## Dependency`,
    ``,
    `- ${dependency}`,
    ``,
    `## Completion`,
    ``,
    `- [ ] All roadmap tasks for ${phase} are complete.`,
    `- [ ] Required automated and manual verification passes.`,
    `- [ ] Phase evidence and exact commit SHA are recorded.`,
    `- [ ] Exit gate is approved.`,
    ``,
    `Roadmap section: \`PROJECT_ROADMAP.md#${Number(phaseNumber) + 3}-phase-${phaseNumber}\``,
  ].join("\n");

  gh(["issue", "create", "--repo", repository, "--title", title, "--body", body, "--label", "phase"]);
}

const protection = {
  required_status_checks: null,
  enforce_admins: true,
  required_pull_request_reviews: {
    dismissal_restrictions: {},
    dismiss_stale_reviews: true,
    require_code_owner_reviews: true,
    require_last_push_approval: false,
    required_approving_review_count: 1,
  },
  restrictions: null,
  required_linear_history: true,
  allow_force_pushes: false,
  allow_deletions: false,
  block_creations: false,
  required_conversation_resolution: true,
  lock_branch: false,
  allow_fork_syncing: true,
};

gh(
  ["api", "--method", "PUT", `repos/${repository}/branches/main/protection`, "--input", "-"],
  JSON.stringify(protection),
);

console.log(`GitHub controls configured for ${repository}`);
