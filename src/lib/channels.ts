import { z } from "zod";

export const CHANNEL_NAME_MAX = 40;
export const CHANNEL_SLUG_MAX = 40;
export const CHANNEL_DESCRIPTION_MAX = 200;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Rush & Recruitment 2027" -> "rush-recruitment-2027" */
export function channelSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, CHANNEL_SLUG_MAX)
    .replace(/-+$/, "");
}

const nameField = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1, "Give the channel a name.")
      .max(CHANNEL_NAME_MAX, `Channel names are at most ${CHANNEL_NAME_MAX} characters.`),
  );

const descriptionField = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().max(CHANNEL_DESCRIPTION_MAX, `Descriptions are at most ${CHANNEL_DESCRIPTION_MAX} characters.`));

/** Fields an officer can change on any channel. */
export const channelEditSchema = z.object({
  name: nameField,
  description: descriptionField,
  visibility: z.enum(["all", "officers"], { message: "Choose who can see the channel." }),
  membersCanPost: z.boolean(),
});

/** A new channel also picks its address (blank: derived from the name). It cannot change later. */
export const channelCreateSchema = channelEditSchema.extend({
  slug: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(
      z
        .string()
        .max(CHANNEL_SLUG_MAX, `Addresses are at most ${CHANNEL_SLUG_MAX} characters.`)
        .refine((s) => s === "" || SLUG_RE.test(s), "Use lowercase letters, numbers and single dashes in the address."),
    ),
});

export type ChannelEditInput = z.infer<typeof channelEditSchema>;
export type ChannelCreateInput = z.infer<typeof channelCreateSchema>;
