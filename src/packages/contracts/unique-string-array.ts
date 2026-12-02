import { z } from "zod";

export function validateUniqueValues(
  values: readonly string[],
  pathForIndex: (index: number) => Array<string | number>,
  label: string,
  context: z.core.$RefinementCtx<unknown>
): void {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value)) {
      context.addIssue({
        code: "custom",
        path: pathForIndex(index),
        message: `Duplicate ${label}: ${value}`
      });
    }
    seen.add(value);
  });
}

export function uniqueStringArray<T extends z.ZodType<string>>(
  schema: T,
  maxLength: number,
  label: string
) {
  return z
    .array(schema)
    .max(maxLength)
    .superRefine((values, context) => {
      validateUniqueValues(values, (index) => [index], label, context);
    });
}
