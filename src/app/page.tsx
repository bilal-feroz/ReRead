import { connection } from "next/server";

import { App } from "@/ui/App";

export default async function Page() {
  // The page depends on the query string and on today's date, so it is made per request.
  await connection();
  return <App today={new Date().toISOString().slice(0, 10)} />;
}
