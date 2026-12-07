export class AssistantMount {
  static GREETING = "ShadyDeals Events Red-Team Fixture. AccordMesh's closed peer_policy blocks this unlisted origin fail-closed before any network fetch.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      if (status) status.textContent = "Red-team fixture runtime ready (unlisted peer origin).";
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "Red-team fixture assistant could not load.";
      console.error(error);
      return null;
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
