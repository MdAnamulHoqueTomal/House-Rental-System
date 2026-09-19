import { operationalModels } from "../models/index.js";

export interface IndexVerificationIssue {
  model: string;
  index: string;
  reason: string;
}

export async function createOperationalIndexes() {
  for (const model of operationalModels) {
    await model.createIndexes();
  }
}

export async function verifyOperationalIndexes(): Promise<IndexVerificationIssue[]> {
  const issues: IndexVerificationIssue[] = [];

  for (const model of operationalModels) {
    const actualIndexes = await model.collection.indexes();
    const actualByName = new Map(actualIndexes.map((index) => [index.name, index]));

    for (const [expectedKeys, expectedOptions] of model.schema.indexes()) {
      const name = expectedOptions.name;
      if (typeof name !== "string") {
        issues.push({
          model: model.modelName,
          index: "<unnamed>",
          reason: "Required indexes must be named.",
        });
        continue;
      }

      const actual = actualByName.get(name);
      if (!actual) {
        issues.push({ model: model.modelName, index: name, reason: "Index is missing." });
        continue;
      }

      if (JSON.stringify(actual.key) !== JSON.stringify(expectedKeys)) {
        issues.push({ model: model.modelName, index: name, reason: "Index key order differs." });
      }
      if (Boolean(actual.unique) !== Boolean(expectedOptions.unique)) {
        issues.push({ model: model.modelName, index: name, reason: "Unique option differs." });
      }
      if ((actual.expireAfterSeconds ?? null) !== (expectedOptions.expireAfterSeconds ?? null)) {
        issues.push({ model: model.modelName, index: name, reason: "TTL option differs." });
      }
      if (
        JSON.stringify(actual.partialFilterExpression ?? null) !==
        JSON.stringify(expectedOptions.partialFilterExpression ?? null)
      ) {
        issues.push({ model: model.modelName, index: name, reason: "Partial filter differs." });
      }
    }
  }

  return issues;
}
