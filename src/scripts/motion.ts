// v2 motion layer (#34, decision #25). Luxurious and subtle:
// scroll reveal once, staggered cards, parallax on the page photo and banners,
// and the compact header — all from one rAF-throttled passive scroll handler.
// `html.motion` is added in <head> only when reduced motion is not requested,
// so content is visible without JS and under prefers-reduced-motion.

const root = document.documentElement;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const header = document.getElementById('header');
const background = document.querySelector<HTMLImageElement>('.page-bg img');
const parallaxImages = [...document.querySelectorAll<HTMLImageElement>('img[data-parallax]')];
const revealTargets = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];

// Stagger grid children inside revealed sections.
revealTargets.forEach((target) => {
  target.querySelectorAll<HTMLElement>('.v2-grid > *').forEach((child, index) => child.style.setProperty('--i', String(index % 6)));
});

const showAll = () => revealTargets.forEach((target) => target.classList.add('is-visible'));

let observer: IntersectionObserver | null = null;
const startReveal = () => {
  if (!root.classList.contains('motion') || !('IntersectionObserver' in window)) { showAll(); return; }
  observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer?.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  revealTargets.forEach((target) => observer!.observe(target));
};

let ticking = false;
const onScroll = () => {
  ticking = false;
  const y = window.scrollY;
  header?.classList.toggle('is-scrolled', y > 24);
  if (!root.classList.contains('motion')) return;
  if (background) background.style.transform = `translate3d(0, ${(y * -0.05).toFixed(1)}px, 0)`;
  for (const image of parallaxImages) {
    const box = image.parentElement!.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) continue;
    image.style.transform = `translate3d(0, ${(box.top * -0.1).toFixed(1)}px, 0)`;
  }
};
const requestTick = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };

window.addEventListener('scroll', requestTick, { passive: true });
window.addEventListener('resize', requestTick, { passive: true });
reduce.addEventListener('change', () => {
  root.classList.toggle('motion', !reduce.matches);
  if (reduce.matches) {
    observer?.disconnect();
    showAll();
    [background, ...parallaxImages].forEach((image) => { if (image) image.style.transform = ''; });
  }
});

startReveal();
onScroll();
