import { bootUtility } from "./runtime";
import { createWorkspaceScopedCatalog } from "./workspace-scoped-catalog";

const userDataPath = process.env.DEEPWRITE_USER_DATA_PATH?.trim();
if (!userDataPath)
  throw new Error("Core Utility requires DEEPWRITE_USER_DATA_PATH.");

bootUtility("core", {
  mode: "catalog-store",
  commandHandler: createWorkspaceScopedCatalog(userDataPath)
});
