/** A pro earns the badge with two or more circles and a 4.8+ average from at least one review. */
export function topProEligible(input: {
  circleCount: number;
  overallRating?: number | null;
  overallCount?: number | null;
}) {
  const count = input.overallCount ?? 0;
  const rating = input.overallRating;
  return input.circleCount >= 2 && count >= 1 && rating != null && rating >= 4.8;
}
