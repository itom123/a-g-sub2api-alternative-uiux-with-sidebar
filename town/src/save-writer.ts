/** The oldest engine allowed to mutate a save, independently of Inkline's world format. */
export const SAVE_WRITER_VERSION = 18

/** Legacy saves have no requirement. Unknown or malformed requirements must never be ignored. */
export const requireSaveWriter = (file: Record<string, unknown>): void => {
  if (!("agCompatibility" in file)) return
  const header = file.agCompatibility as Record<string, unknown> | null
  if (!header || typeof header !== "object" || Array.isArray(header) || header.version !== 1 ||
      !Number.isSafeInteger(header.minimumWriter) || (header.minimumWriter as number) < 1) {
    throw new Error("Invalid town save writer requirement")
  }
  if ((header.minimumWriter as number) > SAVE_WRITER_VERSION) {
    throw new Error(`Town save is read-only: requires writer ${header.minimumWriter}, current ${SAVE_WRITER_VERSION}`)
  }
}

export const writerRequirement = (previous: unknown) => ({
  ...(previous as Record<string, unknown> | undefined),
  version: 1,
  minimumWriter: SAVE_WRITER_VERSION
})
