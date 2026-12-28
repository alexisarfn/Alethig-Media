// Mueve el fondo del home con el scroll (ver components/home/ScrollScene.astro).
// Las luces 1 y 2 se encienden al salir del hero; la 3, al llegar a la
// siguiente sección marcada con data-scene-window. El zoom sigue toda la página.
const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function initScrollScene(): void {
  const scene = document.querySelector<HTMLElement>('[data-scroll-scene]');
  const camera = scene?.querySelector<HTMLElement>('[data-scene-camera]');
  if (!scene || !camera) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const lights = Array.from(scene.querySelectorAll<HTMLElement>('[data-scene-light]'));
  const nextWindow = document.querySelector<HTMLElement>('[data-scene-window]');
  let queued = false;

  const render = () => {
    queued = false;
    const vh = window.innerHeight;
    const y = window.scrollY;
    const hero = y / vh;
    const page = clamp(y / Math.max(1, document.documentElement.scrollHeight - vh));
    const arrive = nextWindow ? 1 - nextWindow.getBoundingClientRect().top / vh : hero - 1;

    const levels = [clamp((hero - 0.04) / 0.28), clamp((hero - 0.36) / 0.3), clamp((arrive - 0.3) / 0.5)];
    lights.forEach((el, i) => { el.style.opacity = levels[i].toFixed(3); });
    camera.style.transform = `scale(${(1 + clamp(hero) * 0.1 + page * 0.35).toFixed(4)})`;
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  };

  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  render();
}
