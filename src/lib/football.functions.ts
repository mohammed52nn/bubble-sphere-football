import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { discover, profileFor } from "./football/research.server";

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
