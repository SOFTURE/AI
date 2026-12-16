// The rule score of two profiles: how alike their names, addresses, places and soft keys are, in [0, 1]. Pure, so
// an app can test its thresholds on its own data before it ingests anything.
import { normaliseName } from "./keys.js";

/** A point on Earth in degrees. */
export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

/** What the score compares: everything known about one side, already normalised. */
export interface MatchProfile {
  /** Names as written; compared after `normaliseName`. */
  readonly names: readonly string[];
  /** Addresses after `normaliseAddress`. */
  readonly addresses: readonly string[];
  readonly points: readonly GeoPoint[];
  /** Soft keys as `type:value`. */
  readonly softKeys: readonly string[];
}

export interface ScoreWeights {
  readonly name: number;
  readonly address: number;
  readonly geo: number;
  readonly softKeys: number;
}

export interface GeoScale {
  /** At or within this distance the places score 1. */
  readonly closeMeters: number;
  /** At or beyond this distance they score 0; linear between. */
  readonly farMeters: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { name: 0.5, address: 0.2, geo: 0.2, softKeys: 0.1 };
export const DEFAULT_GEO_SCALE: GeoScale = { closeMeters: 50, farMeters: 1000 };

/** The score and its parts; a part is `null` when one side has nothing to compare. */
export interface MatchScore {
  readonly score: number;
  readonly name: number | null;
  readonly address: number | null;
  readonly geo: number | null;
  readonly softKeys: number | null;
  /** The smallest distance between the two sides' points, in metres; `null` without points on both. */
  readonly distanceMeters: number | null;
}

const EARTH_RADIUS_METERS = 6_371_008.8;

/** Great-circle distance in metres (haversine). */
export function getDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Dice coefficient of the character bigrams of two strings (spaces kept): 1 for equal strings, 0 for nothing shared. */
export function getBigramSimilarity(a: string, b: string): number {
  if (a === b) return a === "" ? 0 : 1;
  if (a.length < 2 || b.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let index = 0; index < a.length - 1; index += 1) {
    const bigram = a.slice(index, index + 2);
    counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
  }
  let shared = 0;
  for (let index = 0; index < b.length - 1; index += 1) {
    const bigram = b.slice(index, index + 2);
    const count = counts.get(bigram) ?? 0;
    if (count > 0) {
      shared += 1;
      counts.set(bigram, count - 1);
    }
  }
  return (2 * shared) / (a.length - 1 + (b.length - 1));
}

/** How alike two names are, in [0, 1], after `normaliseName` (legal forms dropped, words sorted). */
export function getNameSimilarity(a: string, b: string): number {
  return getBigramSimilarity(normaliseName(a), normaliseName(b));
}

function getBestPair<T>(left: readonly T[], right: readonly T[], compare: (a: T, b: T) => number): number | null {
  if (left.length === 0 || right.length === 0) return null;
  let best = 0;
  for (const a of left) for (const b of right) best = Math.max(best, compare(a, b));
  return best;
}

/**
 * The weighted score of two profiles. Parts one side cannot supply are left out and the remaining weights scaled up,
 * so two listings without coordinates are judged on name and address alone. `0` when no part can be compared.
 */
export function scoreProfiles(left: MatchProfile, right: MatchProfile, weights: ScoreWeights = DEFAULT_WEIGHTS, geoScale: GeoScale = DEFAULT_GEO_SCALE): MatchScore {
  const name = getBestPair(left.names, right.names, getNameSimilarity);
  const address = getBestPair(left.addresses, right.addresses, getBigramSimilarity);
  const distanceMeters = getSmallestDistance(left.points, right.points);
  const geo = distanceMeters === null ? null : getGeoScore(distanceMeters, geoScale);
  const softKeys = left.softKeys.length === 0 || right.softKeys.length === 0 ? null : left.softKeys.some((key) => right.softKeys.includes(key)) ? 1 : 0;

  const parts: [number | null, number][] = [
    [name, weights.name],
    [address, weights.address],
    [geo, weights.geo],
    [softKeys, weights.softKeys],
  ];
  let total = 0;
  let weightSum = 0;
  for (const [value, weight] of parts) {
    if (value === null || weight <= 0) continue;
    total += value * weight;
    weightSum += weight;
  }
  const score = weightSum === 0 ? 0 : roundScore(total / weightSum);
  return { score, name, address, geo, softKeys, distanceMeters };
}

function getSmallestDistance(left: readonly GeoPoint[], right: readonly GeoPoint[]): number | null {
  if (left.length === 0 || right.length === 0) return null;
  let smallest = Number.POSITIVE_INFINITY;
  for (const a of left) for (const b of right) smallest = Math.min(smallest, getDistanceMeters(a, b));
  return smallest;
}

function getGeoScore(distanceMeters: number, scale: GeoScale): number {
  if (distanceMeters <= scale.closeMeters) return 1;
  if (distanceMeters >= scale.farMeters) return 0;
  return (scale.farMeters - distanceMeters) / (scale.farMeters - scale.closeMeters);
}

function roundScore(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
