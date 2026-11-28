import { PostgresStore } from "./store/postgres.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const store = new PostgresStore(url);
try {
  const applied = await store.migrate();
  console.log(applied.length ? `applied: ${applied.join(", ")}` : "schema up to date");
} finally {
  await store.close();
}
