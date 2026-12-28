import type { APIRoute } from "astro";
import rawLedger from "../data/provisional-publications.json?raw";
import { provisionalLedgerSchema } from "../data/provisional";

// The public checksum refers to these exact bytes.
provisionalLedgerSchema.parse(JSON.parse(rawLedger));
export const GET: APIRoute = () => new Response(rawLedger, {
  headers: { "Content-Type": "application/json; charset=utf-8" }
});
