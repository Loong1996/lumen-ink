import * as THREE from 'three';

// A line of small migrating geese. Each wing bends independently at the
// wrist. A travelling phase along the flock keeps it loose in a turn.
const birds = [
  [0, 0, 0, 1.3],
  [1.68, 0.48, -0.82, 1.05],
  [3.6, 1.14, -2.14, 0.9],
  [5.06, 1.72, -3.44, 0.72],
  [1.2, -0.77, 1.46, 1.08],
  [2.95, -1.52, 2.94, 0.92],
  [5.1, -1.85, 5.02, 0.77],
];

export function createGeese() {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(birds.length * 15 * 9), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const material = new THREE.MeshBasicMaterial({
    color: 0x343c39,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  material.forceSinglePass = true;
  const flock = new THREE.Mesh(geometry, material);
  flock.frustumCulled = false;
  function update(time: number, spread: number, portrait: number, flight = 99, temple = false) {
    // Cross the pass from the right and disappear into the mist before
    // the next flight enters. The birds never glide backwards.
    const scatter = flight < 6.8;
    const pass = scatter ? flight * 3.82 - 9.7 : ((time * 0.92 + 18.55) % 34) - 14;
    const angle = 0.58 + 0.17 * Math.sin(time * 0.14);
    // Take off in a tight group from the pines in front of the western hall,
    // then fan out into the gap between its roof and the bell pavilion.
    const rising = scatter && temple;
    const fan = rising ? 0.22 + 0.28 * THREE.MathUtils.smoothstep(flight, 0, 2.2) : 1;
    const fx = rising ? 9.73 - 2.11 * flight - 0.12 * flight * flight : scatter ? 7.2 - 2.88 * flight : -pass;
    const fz = rising
      ? -17.45 + 0.54 * Math.sin(0.87 * flight) - 0.2 * flight
      : scatter
        ? -18 + flight * 0.95
        : -47.2 + pass * 0.34;
    const fy = rising
      ? 5.76 + portrait * 0.66 + 0.93 * flight + 0.27 * Math.min(2 * flight, 1)
      : scatter
        ? 8.7 + flight * 1.88
        : 14.93 + Math.sin(pass * 0.19) * 1.59;
    material.opacity =
      THREE.MathUtils.smoothstep(pass, -14, -8) * (1 - THREE.MathUtils.smoothstep(pass, 11, 17));
    if (scatter)
      material.opacity =
        THREE.MathUtils.smoothstep(flight, 0, 0.37) * (1 - THREE.MathUtils.smoothstep(flight, 4.7, 6.65));
    flock.visible = material.opacity > 0.005;
    let i = 0;
    birds.forEach(([dx, dy, dz, size], b) => {
      const px = fx * spread + dx * Math.cos(angle) * Math.max(0.76, spread) * fan;
      const py = (fy + dy * fan + Math.sin(0.73 * time + b) * 0.15) * (rising ? 1 : 1 + 0.37 * portrait);
      const pz = fz + (dz + dx * Math.sin(angle)) * fan;
      const scale = size * (1 - portrait * 0.16) * (rising ? 0.242 : scatter ? 0.79 : 1);
      const phase = 5.1 * time + b * 0.71;
      const lift = Math.sin(phase) * 0.37 * (0.57 + 0.43 * Math.cos(0.82 * time + b * 0.19));
      const elbow = Math.sin(phase - 0.96) * 0.29;
      function point(x: number, y: number, z = 0) {
        positions.setXYZ(
          i++,
          px + scale * (x * 0.84 - z * 0.62),
          py + scale * (y + z * 0.1),
          pz + scale * (x * 0.62 + z * 0.84)
        );
      }
      point(-0.65, 0.044);
      point(0.39, 0.1);
      point(0.27, -0.08);
      point(-0.41, 0.075);
      point(0.25, 0.1);
      point(0.62, -0.03);
      point(-0.67, 0.027);
      point(-0.59, 0.092);
      point(-0.42, 0.053);
      for (const side of [-1, 1]) {
        const y = lift + 0.09 + side * 0.084;
        const tip = lift + elbow + 0.046 + side * 0.18;
        point(-0.22, 0.04);
        point(-0.17, y, 0.47 * side);
        point(0.25, 0.0);
        point(0.25, 0.0);
        point(-0.17, y, 0.47 * side);
        point(0.14, y - 0.045, 0.49 * side);
        point(-0.17, y, 0.47 * side);
        point(0.22, tip, 1.04 * side);
        point(0.14, y - 0.045, 0.49 * side);
        point(0.14, y - 0.045, 0.49 * side);
        point(0.22, tip, 1.04 * side);
        point(0.39, tip - 0.065, 0.93 * side);
        point(0.21, tip, 0.91 * side);
        point(0.33, tip + 0.08, 1.14 * side);
        point(0.26, tip - 0.03, 1.0 * side);
        point(0.19, tip, 0.88 * side);
        point(0.51, tip + 0.018, 1.07 * side);
        point(0.31, tip - 0.066, 0.92 * side);
      }
    });
    positions.needsUpdate = true;
  }
  return { flock, update };
}
