import {
  CommandEnvelopeSchema,
  createEnvelope,
  LongReadChapterAudioInputSchema,
  type LongReadChapterAudioInput,
  LongReadChapterAudioResultSchema,
  LongReplaceChapterAudioInputSchema,
  type LongReplaceChapterAudioInput,
  LongReplaceChapterAudioResultSchema,
  LongDeleteChapterAudioInputSchema,
  type LongDeleteChapterAudioInput,
  LongDeleteChapterAudioResultSchema
} from "@deepwrite/contracts";
import { browserId, invokeCommand } from "./invoke";
async function invoke(type: string, payload: unknown) {
  const id = browserId("cmd_audio");
  return invokeCommand<unknown>(
    CommandEnvelopeSchema.parse(
      createEnvelope(type, payload, { id, correlationId: id })
    )
  );
}
export async function readChapterAudio(input: LongReadChapterAudioInput) {
  return LongReadChapterAudioResultSchema.parse(
    await invoke(
      "long.readChapterAudio",
      LongReadChapterAudioInputSchema.parse(input)
    )
  );
}
export async function replaceChapterAudio(input: LongReplaceChapterAudioInput) {
  return LongReplaceChapterAudioResultSchema.parse(
    await invoke(
      "long.replaceChapterAudio",
      LongReplaceChapterAudioInputSchema.parse(input)
    )
  );
}
export async function deleteChapterAudio(input: LongDeleteChapterAudioInput) {
  return LongDeleteChapterAudioResultSchema.parse(
    await invoke(
      "long.deleteChapterAudio",
      LongDeleteChapterAudioInputSchema.parse(input)
    )
  );
}
