import { FILM } from '@/content/film';

/** The film. Nothing but the picture is loaded until somebody presses Play; enhance/film.ts opens it large, with sound. */
export const Film = ({ first }: { first?: boolean }) => (
  <div className="film" data-film>
    <picture>
      <img
        src="/film/samp360-film-poster.webp"
        width={1920}
        height={1080}
        alt="Scene from the film: white dots on royal blue draw a map of the world"
        loading={first ? 'eager' : 'lazy'}
      />
    </picture>
    <video
      data-teaser="/film/samp360-film-teaser.mp4"
      muted
      loop
      playsInline
      preload="none"
      aria-hidden="true"
      tabIndex={-1}
    />
    <a className="film-play" href="/film/samp360-film.mp4" data-play>
      <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden>
        <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
      </svg>
      <span>
        Play film <small>{FILM.seconds} seconds, with music</small>
      </span>
    </a>
  </div>
);
