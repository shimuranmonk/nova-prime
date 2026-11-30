export const LIVE_TRAINING_MAX_AMOUNT = 255;

export function usesTrainerSeries(program, { trainer, randomOrder }) {
  return Boolean(trainer && program && (randomOrder || program.steps.some(step =>
    step.enabled && (step.variants.length > 1 || step.scatter > 0))));
}
