// Which Start Here steps a page waits on. Every lock (page gates, the home
// cards) asks this one rule so a step's button never leads to a locked page.
export type OnboardingNeed = "brand" | "photos" | "content" | "database";

export type Steps = { step1Brand: boolean; step2Photos: boolean; contentCreated: boolean };

/** The three content steps decide whether login lands on Start Here or the workspace. */
export function hasCompletedContentSteps(progress: Steps): boolean {
  return progress.step1Brand && progress.step2Photos && progress.contentCreated;
}

/** Steps still to finish before a page that needs `needs` opens; empty means open. */
export function stepsStillNeeded(progress: Steps, needs: OnboardingNeed): OnboardingNeed[] {
  if (needs === "database") return [];
  if (needs === "brand") return progress.step1Brand ? [] : ["brand"];
  if (needs === "photos") {
    if (progress.step2Photos) return [];
    return progress.step1Brand ? ["photos"] : ["brand", "photos"];
  }
  return progress.contentCreated ? [] : ["content"];
}
