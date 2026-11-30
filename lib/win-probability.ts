/**
 * Exact win / draw probability for the two-team GW matchup.
 *
 * Final difference  D = (pointsA − pointsB) + Σ_p (wA_p − wB_p) · X_p
 * where X_p is the points player p still scores and w are the summed effective
 * multipliers of p in each team. Players owned equally by both teams cancel out.
 *
 * Each X_p gets a discrete distribution (0..MAX points); the distribution of D is
 * obtained by exact convolution - deterministic, no random sampling.
 */

/** Points from a full fixture when the player plays (cap per fixture). */
const MAX_POINTS_PER_FIXTURE = 25;
/** Max returns (goal/assist events) modelled per fixture. */
const MAX_RETURN_EVENTS = 6;
const POINTS_PER_RETURN = 4;
/** Appearance: 2 pts (60+ min) with this probability, otherwise 1 pt. */
const P_FULL_APPEARANCE = 0.78;
/** When a player has ≥1 return: bonus 1 or 2 with this total probability. */
const P_BONUS_GIVEN_RETURN = 0.42;
const BONUS_MEAN_GIVEN_RETURN = P_BONUS_GIVEN_RETURN * 1.5;

export type ProbabilityPlayer = {
  element: number;
  name: string;
  /** Summed effective multipliers in team A / team B (0 if not owned). */
  weightA: number;
  weightB: number;
  /** Chance to play the not-started fixtures (0..1). */
  availability: number;
  /** Fixtures not started yet. */
  notStartedFixtures: number;
  /** Remaining share (0..1) of fixtures in progress where the player is on the pitch. */
  liveRemaining: number[];
  /** Expected points of a full fixture when the player plays. */
  meanPerFixture: number;
};

export type KeyPlayer = {
  element: number;
  name: string;
  /** weightA − weightB: > 0 helps team A, < 0 helps team B. */
  difference: number;
  /** Spread the player adds to the result (|difference| × standard deviation). */
  impact: number;
};

export type WinProbability = {
  winA: number;
  winB: number;
  draw: number;
  keyPlayers: KeyPlayer[];
};

function poissonPmf(lambda: number, maxK: number): number[] {
  const pmf: number[] = [];
  let term = Math.exp(-lambda);
  let total = 0;
  for (let k = 0; k < maxK; k += 1) {
    pmf.push(term);
    total += term;
    term = (term * lambda) / (k + 1);
  }
  pmf.push(Math.max(0, 1 - total)); // tail folded into the last bucket
  return pmf;
}

/** Convolution of two pmfs over non-negative points. */
function convolve(first: number[], second: number[], maxPoints = Infinity): number[] {
  const length = Math.min(first.length + second.length - 1, maxPoints + 1);
  const result = new Array<number>(length).fill(0);
  first.forEach((p1, i) => {
    if (p1 === 0) return;
    second.forEach((p2, j) => {
      result[Math.min(i + j, length - 1)] += p1 * p2;
    });
  });
  return result;
}

const expectedFullFixture = (lambda: number) =>
  1 + P_FULL_APPEARANCE + POINTS_PER_RETURN * lambda + BONUS_MEAN_GIVEN_RETURN * (1 - Math.exp(-lambda));

/** Return-event rate λ so that a full fixture averages `mean` points. */
export function lambdaForMean(mean: number): number {
  if (mean <= expectedFullFixture(0)) return 0;
  let low = 0;
  let high = 8;
  for (let step = 0; step < 40; step += 1) {
    const mid = (low + high) / 2;
    if (expectedFullFixture(mid) < mean) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Points distribution of one full fixture given that the player plays. */
function fullFixturePmf(mean: number): number[] {
  const lambda = lambdaForMean(mean);
  // Low expectations (< 1.78): only appearance points, P(2 pts) lowered to match.
  const pFull = lambda > 0 ? P_FULL_APPEARANCE : Math.min(Math.max(mean - 1, 0), 1);
  const appearance = [0, 1 - pFull, pFull];

  const returns = poissonPmf(lambda, MAX_RETURN_EVENTS);
  const returnPoints = new Array<number>(MAX_RETURN_EVENTS * POINTS_PER_RETURN + 3).fill(0);
  returns.forEach((p, events) => {
    const points = events * POINTS_PER_RETURN;
    if (events === 0) {
      returnPoints[points] += p;
    } else {
      returnPoints[points] += p * (1 - P_BONUS_GIVEN_RETURN);
      returnPoints[points + 1] += (p * P_BONUS_GIVEN_RETURN) / 2;
      returnPoints[points + 2] += (p * P_BONUS_GIVEN_RETURN) / 2;
    }
  });

  return convolve(appearance, returnPoints, MAX_POINTS_PER_FIXTURE);
}

/** Points still to come in a fixture in progress (only goal/assist returns). */
function liveFixturePmf(mean: number, remaining: number): number[] {
  const lambda = lambdaForMean(mean) * Math.min(Math.max(remaining, 0), 1);
  const pmf = new Array<number>(MAX_RETURN_EVENTS * POINTS_PER_RETURN + 1).fill(0);
  poissonPmf(lambda, MAX_RETURN_EVENTS).forEach((p, events) => {
    pmf[events * POINTS_PER_RETURN] += p;
  });
  return pmf;
}

/** Distribution of all points the player still scores this GW. */
export function playerPointsPmf(player: ProbabilityPlayer): number[] {
  let notStarted = [1];
  for (let fixture = 0; fixture < player.notStartedFixtures; fixture += 1) {
    notStarted = convolve(notStarted, fullFixturePmf(player.meanPerFixture));
  }
  const availability = Math.min(Math.max(player.availability, 0), 1);
  let pmf = notStarted.map((p, points) => p * availability + (points === 0 ? 1 - availability : 0));

  player.liveRemaining.forEach((remaining) => {
    pmf = convolve(pmf, liveFixturePmf(player.meanPerFixture, remaining));
  });
  return pmf;
}

export function pmfMean(pmf: number[]): number {
  return pmf.reduce((sum, p, points) => sum + p * points, 0);
}

function pmfStdDev(pmf: number[]): number {
  const mean = pmfMean(pmf);
  return Math.sqrt(pmf.reduce((sum, p, points) => sum + p * (points - mean) ** 2, 0));
}

export function computeWinProbability(
  currentA: number,
  currentB: number,
  players: ProbabilityPlayer[],
  keyPlayerCount = 3,
): WinProbability {
  // Distribution of D stored as an array over [low, low + length).
  let low = Math.round(currentA - currentB);
  let distribution = [1];
  const keyPlayers: KeyPlayer[] = [];

  players.forEach((player) => {
    const difference = player.weightA - player.weightB;
    if (difference === 0) return;
    const pmf = playerPointsPmf(player);

    const span = Math.abs(difference) * (pmf.length - 1);
    const next = new Array<number>(distribution.length + span).fill(0);
    const shift = difference < 0 ? span : 0; // keep indices non-negative
    distribution.forEach((pD, index) => {
      if (pD < 1e-15) return;
      pmf.forEach((pX, points) => {
        if (pX === 0) return;
        next[index + shift + difference * points] += pD * pX;
      });
    });
    low -= shift;
    distribution = next;

    keyPlayers.push({
      element: player.element,
      name: player.name,
      difference,
      impact: Math.abs(difference) * pmfStdDev(pmf),
    });
  });

  let winA = 0;
  let winB = 0;
  let draw = 0;
  distribution.forEach((p, index) => {
    const value = low + index;
    if (value > 0) winA += p;
    else if (value < 0) winB += p;
    else draw += p;
  });
  const total = winA + winB + draw || 1;

  return {
    winA: winA / total,
    winB: winB / total,
    draw: draw / total,
    keyPlayers: keyPlayers.sort((a, b) => b.impact - a.impact).slice(0, keyPlayerCount),
  };
}
