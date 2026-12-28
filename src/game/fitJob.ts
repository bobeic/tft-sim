/** Entry points for scripts/fit-strength.mjs, which runs `sample` on every core. */
import { loadSim } from './load';
import { sampleFights } from './samples';
import { checkStrength, type FightSample, fitStrength, type StrengthModel } from './strength';

const sim = loadSim();

export function sample(job: { count: number; seed: number }): FightSample[] {
  return sampleFights(job.count, job.seed, sim);
}

/** Fits on 90% of the fights and checks on the rest. */
export function fit(samples: FightSample[]): { model: StrengthModel; test: { accuracy: number; logLoss: number }; train: { accuracy: number; logLoss: number } } {
  const cut = Math.floor(samples.length * 0.9);
  const model = fitStrength(samples.slice(0, cut), sim);
  return { model, train: checkStrength(samples.slice(0, cut), model, sim), test: checkStrength(samples.slice(cut), model, sim) };
}
