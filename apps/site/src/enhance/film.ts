import { calm, type Off } from './mount';
import { overlay } from './zoom';

/** Silent moving pictures while the film is in view, and the whole film with sound after a press on Play. */
export function film(root: ParentNode): Off {
  const offs = [...root.querySelectorAll<HTMLElement>('[data-film]')].map((box) => {
    const teaser = box.querySelector('video')!;
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    let look: IntersectionObserver | undefined;
    if (!calm() && !saving) {
      look = new IntersectionObserver(
        ([e]) => {
          if (!e!.isIntersecting) return teaser.pause();
          if (!teaser.src) teaser.src = teaser.dataset.teaser!;
          teaser.play().then(
            () => teaser.classList.add('on'),
            () => {},
          );
        },
        { threshold: 0.5 },
      );
      look.observe(box);
    }
    const play = (e: Event) => {
      e.preventDefault();
      teaser.pause();
      const v = document.createElement('video');
      v.controls = true;
      v.playsInline = true;
      v.poster = box.querySelector('img')!.getAttribute('src')!;
      const at = (e.currentTarget as HTMLAnchorElement).getAttribute('href')!;
      const files: [string, string][] =
        innerWidth < 800
          ? [[at.replace('.mp4', '-small.mp4'), 'video/mp4']]
          : [
              [at.replace('.mp4', '.webm'), 'video/webm; codecs="av01.0.08M.08, opus"'],
              [at, 'video/mp4'],
            ];
      for (const [src, type] of files) v.append(Object.assign(document.createElement('source'), { src, type }));
      overlay('over-film', 'The Samp360 DIY film', v, () => {
        v.pause();
        if (!calm() && teaser.src) void teaser.play().catch(() => {});
      });
      void v.play().catch(() => {});
      v.focus();
    };
    const button = box.querySelector('[data-play]')!;
    button.addEventListener('click', play);
    return () => {
      look?.disconnect();
      teaser.pause();
      button.removeEventListener('click', play);
    };
  });
  return () => offs.forEach((f) => f());
}
