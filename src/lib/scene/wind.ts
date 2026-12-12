export const COMMON_GLSL_WIND = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uWindGust;

  float windWave(vec3 p, float rate, float phase) {
    vec3 dir = normalize(vec3(1.0, 0.0, -0.25));
    float along = dot(p, dir) * 0.32;
    float w1 = sin(uTime * 0.85 * rate - along + phase);
    float w2 = sin(uTime * 0.27 - along * 0.3) * 0.25 + 0.75;
    return (w1 * 0.45 + 0.55) * w2;
  }

  vec3 treeWindOffset(vec3 p) {
    vec3 dir = normalize(vec3(1.0, 0.0, -0.25));
    float h = smoothstep(1.2, 8.0, p.y);
    float strength = uWindStrength + uWindGust * 4.0;
    vec3 sway = dir * (h * h * 0.07 * strength * windWave(p, 1.0, 0.0));
    vec3 gustPush = vec3(h * h * 1.1, -h * 1.1 * 0.15, 0.0) * uWindGust;
    return sway + gustPush;
  }
`;
