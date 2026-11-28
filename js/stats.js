/* Statistics module: standard normal PDF, CDF (Phi) and inverse CDF.
 * CDF uses erf via a positive-term series (|x|<2.5) and a continued fraction for erfc (tails),
 * giving ~1e-15 accuracy without lookup tables. Inverse uses Acklam's rational approximation
 * refined with Halley steps against the accurate CDF. */
(function (root) {
  const SQRT2 = Math.SQRT2, SQRTPI = Math.sqrt(Math.PI);

  function erf(x) { // erf(x) = 2/sqrt(pi) * e^(-x^2) * sum 2^n x^(2n+1)/(2n+1)!!   (no cancellation)
    let term = x, sum = x;
    for (let n = 1; n < 200; n++) {
      term *= 2 * x * x / (2 * n + 1);
      sum += term;
      if (Math.abs(term) < 1e-17 * Math.abs(sum)) break;
    }
    return 2 / SQRTPI * Math.exp(-x * x) * sum;
  }
  function erfcPos(x) { // x >= 2.5: continued fraction K(k/2 / x)
    let t = x;
    for (let k = 150; k >= 1; k--) t = x + (k / 2) / t;
    return Math.exp(-x * x) / (SQRTPI * t);
  }
  function erfc(x) {
    const ax = Math.abs(x);
    if (ax < 2.5) return 1 - erf(x);
    const v = erfcPos(ax);
    return x > 0 ? v : 2 - v;
  }
  const pdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  const cdf = (z) => 0.5 * erfc(-z / SQRT2);

  const A = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const B = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const C = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const D = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  function inv(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const pl = 0.02425; let x;
    if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((C[0]*q+C[1])*q+C[2])*q+C[3])*q+C[4])*q+C[5]) / ((((D[0]*q+D[1])*q+D[2])*q+D[3])*q+1); }
    else if (p <= 1 - pl) { const q = p - 0.5, r = q * q; x = (((((A[0]*r+A[1])*r+A[2])*r+A[3])*r+A[4])*r+A[5])*q / (((((B[0]*r+B[1])*r+B[2])*r+B[3])*r+B[4])*r+1); }
    else { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((C[0]*q+C[1])*q+C[2])*q+C[3])*q+C[4])*q+C[5]) / ((((D[0]*q+D[1])*q+D[2])*q+D[3])*q+1); }
    for (let i = 0; i < 3; i++) { // Halley refinement
      const e = cdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  }
  const api = { erf, erfc, pdf, cdf, inv };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { stats: api });
})(typeof self !== "undefined" ? self : this);
