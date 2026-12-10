import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { discover, profileFor } from "./football/research.server";
import { MAX_CHARS, MIN_CHARS } from "./football/suggest";
import { suggest } from "./football/suggest.server";

const discoverInput = z.object({
  query: z.string().trim().max(200).nullable().default(null),
  exclude: z.array(z.string()).max(30).default([]),
  /** Search by name only and never spend AI credits (for pickers that search while the person types). */
  freeOnly: z.boolean().default(false),
});

export const discoverPlayers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => discoverInput.parse(data))
  .handler(async ({ data }) => discover(data.query, data.exclude, { freeOnly: data.freeOnly }));

const profileInput = z.object({
  latinName: z.string().trim().min(1).max(120),
  displayName: z.string().trim().min(1).max(120),
  qid: z.string().regex(/^Q\d{1,12}$/).optional(),
  role: z.enum(["player", "keeper", "coach"]).optional(),
  refresh: z.boolean().default(false),
});

export const getPlayerProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => profileInput.parse(data))
  .handler(async ({ data }) => profileFor(data));

const suggestInput = z.object({
  /** The text typed so far in the search box. */
  query: z.string().trim().min(MIN_CHARS).max(MAX_CHARS),
});

/** Web suggestions while typing (Wikidata only, free). An empty list means "none", never an error. */
export const suggestPlayers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => suggestInput.parse(data))
  .handler(async ({ data }) => suggest(data.query));
