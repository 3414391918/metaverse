import { z } from "zod";
import { EnvelopeBaseSchema } from "./envelope";
import { LongBookIdSchema, LongChapterCardIdSchema } from "./long-workspace";
import {
  LongWriteDocumentInputSchema,
  LongWriteDocumentResultSchema
} from "./long-workspace-api";

export const LONG_CHAPTER_AUDIO_MAX_BYTES = 32 * 1024 * 1024;
const revision = z.string().regex(/^[a-f0-9]{64}$/u);
const filename = z
  .string()
  .max(256)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*\.mp3$/iu);
export const LongReadChapterAudioInputSchema = z
  .object({
    bookId: LongBookIdSchema,
    chapterCardId: LongChapterCardIdSchema,
    filename
  })
  .strict();
export const LongReadChapterAudioResultSchema = z.object({ revision }).strict();
export const LongDeleteChapterAudioInputSchema =
  LongReadChapterAudioInputSchema.extend({
    offset: z.number().int().nonnegative(),
    expectedContent: LongWriteDocumentInputSchema.shape.content,
    expectedRevision: revision
  });
export const LongReplaceChapterAudioInputSchema =
  LongDeleteChapterAudioInputSchema.extend({
    audioDataUrl: z
      .string()
      .max(Math.ceil(LONG_CHAPTER_AUDIO_MAX_BYTES / 3) * 4 + 32)
      .regex(/^data:audio\/mpeg;base64,[A-Za-z0-9+/]+={0,2}$/u)
  });
const edited = z
  .object({
    content: LongWriteDocumentInputSchema.shape.content,
    selectionOffset: z.number().int().nonnegative(),
    document: LongWriteDocumentResultSchema
  })
  .strict();
export const LongDeleteChapterAudioResultSchema = edited.extend({
  fileDeleted: z.boolean()
});
export const LongReplaceChapterAudioResultSchema = edited.extend({
  filename,
  revision
});
export type LongReadChapterAudioInput = z.infer<
  typeof LongReadChapterAudioInputSchema
>;
export type LongReadChapterAudioResult = z.infer<
  typeof LongReadChapterAudioResultSchema
>;
export type LongDeleteChapterAudioInput = z.infer<
  typeof LongDeleteChapterAudioInputSchema
>;
export type LongDeleteChapterAudioResult = z.infer<
  typeof LongDeleteChapterAudioResultSchema
>;
export type LongReplaceChapterAudioInput = z.infer<
  typeof LongReplaceChapterAudioInputSchema
>;
export type LongReplaceChapterAudioResult = z.infer<
  typeof LongReplaceChapterAudioResultSchema
>;
export const LongChapterAudioCommandSchemas = [
  EnvelopeBaseSchema.extend({
    type: z.literal("long.readChapterAudio"),
    payload: LongReadChapterAudioInputSchema
  }),
  EnvelopeBaseSchema.extend({
    type: z.literal("long.deleteChapterAudio"),
    payload: LongDeleteChapterAudioInputSchema
  }),
  EnvelopeBaseSchema.extend({
    type: z.literal("long.replaceChapterAudio"),
    payload: LongReplaceChapterAudioInputSchema
  })
] as const;
