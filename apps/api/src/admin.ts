import { provision } from "./accounts.js";
import { config } from "./config.js";
import { storage } from "./storage.js";
const services = storage(config(process.env));
try {
  await provision(services.db, process.env);
  console.log("Administrator exists. Existing accounts were not modified.");
} catch {
  console.error(
    "Provisioning failed. Check database, credentials and existing FAN conflicts.",
  );
  process.exitCode = 1;
} finally {
  await services.close();
}
