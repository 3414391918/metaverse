interface ShutdownOptions {
  closeWindow(): void;
  shutdownUtilities(): Promise<void>;
  complete(installUpdate: boolean): void;
}

export function createGracefulShutdown(options: ShutdownOptions) {
  let pending: Promise<void> | undefined;
  let installUpdate = false;
  function begin(input: { installUpdate?: boolean } = {}): void {
    installUpdate ||= input.installUpdate === true;
    if (pending) return;
    pending = Promise.resolve().then(async () => {
      options.closeWindow();
      // Retain the existing grace period for document draft recovery.
      await new Promise<void>((resolve) => setTimeout(resolve, 500));
      try {
        await options.shutdownUtilities();
      } catch {
        console.warn("DeepWrite could not complete a shutdown cleanup step.");
      }
      options.complete(installUpdate);
    });
  }
  return { begin };
}
