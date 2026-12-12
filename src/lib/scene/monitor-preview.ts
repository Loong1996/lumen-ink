import { Vector3, VideoTexture, type Mesh, type ShaderMaterial, type PerspectiveCamera } from 'three';

// Project each curved screen onto a native link. The link remains usable
// with a keyboard, when autoplay is blocked, or when video decoding fails.
export function createMonitorPreview(
  mesh: Mesh,
  material: ShaderMaterial,
  link: HTMLAnchorElement,
  channel: string
) {
  const abort = new AbortController();
  const { signal } = abort;
  const poster = material.uniforms.channel.value;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let video: HTMLVideoElement | undefined;
  let texture: VideoTexture | undefined;
  let playing = false;

  function stop() {
    playing = false;
    video?.pause();
    material.uniforms.channel.value = poster;
    material.uniforms.aspect.value = 16 / 9;
  }

  function syncPlayback() {
    if (link.hidden || reduced.matches || document.hidden || !link.matches(':hover, :focus-visible')) {
      stop();
      return;
    }
    if (playing) return;
    if (!video) {
      video = document.createElement('video');
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.src = '/lettra/loops/' + channel + '.mp4';
      texture = new VideoTexture(video);
      video.addEventListener(
        'playing',
        () => {
          if (!playing || !video) return;
          material.uniforms.channel.value = texture;
          material.uniforms.aspect.value = video.videoWidth / video.videoHeight;
        },
        { signal }
      );
      video.addEventListener('error', stop, { signal });
    }
    playing = true;
    video.play().catch(() => {
      if (video?.paused) stop();
    });
  }

  for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
    link.addEventListener(event, syncPlayback, { signal });
  }
  document.addEventListener('visibilitychange', syncPlayback, { signal });
  reduced.addEventListener('change', syncPlayback, { signal });

  function hide() {
    if (link.hidden) return;
    link.hidden = true;
    stop();
  }

  function position(camera: PerspectiveCamera) {
    if (!projectPanel(mesh, camera, link)) hide();
  }

  return {
    hide,
    position,
    dispose() {
      abort.abort();
      hide();
      texture?.dispose();
      video?.removeAttribute('src');
      video?.load();
    },
  };
}

export function projectPanel(mesh: Mesh, camera: PerspectiveCamera, link: HTMLElement) {
  const { min, max } = mesh.geometry.boundingBox!;
  const corners = [
    new Vector3(min.x, min.y, max.z),
    new Vector3(max.x, min.y, max.z),
    new Vector3(min.x, max.y, max.z),
    new Vector3(max.x, max.y, max.z),
  ];
  const point = new Vector3();
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const corner of corners) {
    point.copy(corner).applyMatrix4(mesh.matrixWorld).project(camera);
    const x = ((point.x + 1) * innerWidth) / 2;
    const y = ((1 - point.y) * innerHeight) / 2;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right <= 0 || left >= innerWidth || bottom <= 0 || top >= innerHeight) {
    return false;
  }
  link.style.transform = `translate3d(${left}px,${top}px,0)`;
  link.style.width = right - left + 'px';
  link.style.height = bottom - top + 'px';
  link.hidden = false;
  return true;
}
