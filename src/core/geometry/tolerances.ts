/**
 * Numerical tolerances of the geometry core, audited in P02 (see SCIENCE_CONVENTIONS §9 and §11).
 * All angles in radians. ε = Number.EPSILON ≈ 2.22e-16.
 *
 * Conditioning summary (why these values):
 * - Separations use the atan2 formula with a cancellation-free cross product (p×(q∓p)); the absolute angle error is
 *   a few ε for every θ in [0, π], and the relative error stays ≈ ε even for tiny θ and for π − θ tiny.
 * - A great-circle plane through p and q has a normal whose direction error is ≈ c·ε / sin θ (c ≈ 4). This is the only
 *   quantity that degrades near coincident or antipodal endpoints, so both thresholds are expressed through sin θ.
 * - The triangle collinearity test is scale-free (a sine), so small but valid triangles are not rejected.
 */

/** Machine epsilon for doubles. */
export const EPSILON = Number.EPSILON;

/** A normalized input vector must satisfy |‖v‖ − 1| ≤ this. Normalization itself achieves ≈ 2ε. */
export const UNIT_NORM_TOLERANCE = 1e-14;

/**
 * Points closer than this are "coincident": no arc, plane or triangle side is defined.
 * At the threshold the plane normal error is ≈ 4ε/1e-10 ≈ 9e-6 rad; above 1e-6 rad it is below 1e-9 rad.
 * 1e-10 rad ≈ 2e-5″ is far below any construction input resolution (one screen pixel ≈ 1e-4 rad).
 */
export const COINCIDENT_ANGLE = 1e-10;

/** Points with π − θ below this are treated as antipodal: the minor arc is undefined and a guide is required. */
export const ANTIPODAL_ANGLE = 1e-10;

/**
 * Arcs/planes with θ or π − θ below this are valid but flagged `ill` conditioned
 * (rounding alone moves the plane normal by more than ≈ 1e-9 rad, and input perturbations are amplified by 1/sin θ).
 */
export const ILL_CONDITIONED_ANGLE = 1e-6;

/**
 * Triangle collinearity, scale-free: for each vertex V with neighbours U, W the ratio |det| / (|U−V|·|W−V|) is the sine
 * of the chordal angle at V. If the largest of the three ratios is ≤ this, all three points lie (numerically) on one
 * great circle. Rounding error of the ratio is ≈ 10ε, so 1e-12 (≈ 4500 ε) leaves a wide margin; it rejects only
 * triangles whose every angle is within ≈ 1e-12 rad of 0 or π — independent of the triangle's size.
 */
export const COLLINEAR_SINE = 1e-12;

/** A guided arc's endpoints must lie within this angular distance of the chosen plane. */
export const GUIDE_PLANE_TOLERANCE = 1e-9;

/** Angular slack when testing whether a point lies on a finite arc (parameter range and plane distance). */
export const ON_ARC_TOLERANCE = 1e-12;

/** Small-circle radius within this of 0 or π: the circle degenerates to a single point. */
export const CIRCLE_POINT_ANGLE = 1e-10;

/** |cos ρ| ≤ this: the small circle is classified as a great circle (covers ρ = Math.PI / 2, whose cosine is 6e-17). */
export const GREAT_CIRCLE_OFFSET = 1e-15;

/** Sine of the angle between two plane normals below this: the planes are parallel (same or concentric circles). */
export const PARALLEL_SINE = 1e-12;

/** Angular tolerance for classifying two circles as tangent instead of crossing/disjoint. */
export const TANGENCY_ANGLE = 1e-12;

/** Rounding constant used in conditioning estimates (direction error ≈ ROUNDING_FACTOR·ε / sine). */
export const ROUNDING_FACTOR = 4;
