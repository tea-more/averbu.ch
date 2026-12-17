import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadImage, mount } from './art.js';
import { name, contacts, projects, formatDate } from './content.js';
import { ResourceLinks } from './ResourceLinks.jsx';
import './style.css';

// The standalone preview embeds the artwork and uses a local fragment.
// Hosted builds share one asset directory across the two real documents.
const artwork = document.querySelector('link[as="image"]').href;
const offline = artwork.startsWith('data:');
const home = offline ? '#' : new URL('.', artwork).pathname;
const work = offline ? '#work' : home + 'work/';
function onProjectsPage() {
  if (offline) return location.hash === '#work';
  return location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/') === work;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const external = { target: '_blank', rel: 'noopener noreferrer' };

function Arrow({ direction = 'out' }) {
  return (
    <svg className={'arrow ' + direction} aria-hidden="true" viewBox="0 0 16 16"
      fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M1 8h13M8 2l6 6-6 6" />
    </svg>
  );
}

function Header({ goHome }) {
  return (
    <header>
      <h1><a href={home} onClick={goHome}>{name.toUpperCase()}</a></h1>
      <nav className="socials" aria-label="Social profiles and email">
        {contacts.map(([label, href]) => (
          <a key={label} href={href} {...(href.startsWith('https:') ? external : {})}>
            <span>{label}</span><Arrow />
          </a>
        ))}
      </nav>
    </header>
  );
}

function Projects({ active }) {
  return (
    <section className="panel project-list" aria-label="Projects" inert={!active}>
      <ul className="entries">
        {projects.map(item => (
          <li key={item.id}>
            <a className="entry" href={item.href} {...external}>
              <time dateTime={item.date}>{formatDate(item.date)}</time>
              <span>{item.title}</span>
            </a>
            <ResourceLinks item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Portfolio() {
  const root = useRef(null);
  const scroller = useRef(null);
  const [active, setActive] = useState(onProjectsPage);
  const controller = useRef({ progress: Number(active) });

  function scrollToSheet(showProjects, instant = false) {
    const box = scroller.current;
    box.scrollTo({
      top: showProjects ? box.scrollHeight - box.clientHeight : 0,
      behavior: instant || reducedMotion.matches ? 'instant' : 'smooth'
    });
  }

  function navigate(event, showProjects) {
    // Preserve the browser's standard shortcuts for opening a link in a new tab.
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    scrollToSheet(showProjects);
  }

  function handleScroll() {
    const box = scroller.current;
    const end = Math.max(1, box.scrollHeight - box.clientHeight);
    const p = box.scrollTop <= 1 ? 0 : box.scrollTop >= end - 1 ? 1 : box.scrollTop / end;
    const showing = p > .5;
    root.current.style.setProperty('--p', String(p));
    controller.current.progress = reducedMotion.matches ? Number(showing) : p * p * (3 - 2 * p);
    controller.current.update?.();
    setActive(showing);

    // Only commit a route when a snap finishes. A partial gesture is reversible.
    if (offline) {
      if (p === 1 && !onProjectsPage()) location.hash = 'work';
      if (p === 0 && onProjectsPage()) location.hash = '';
      return;
    }
    if (p === 1 && !onProjectsPage()) {
      history.pushState({ fromCover: true }, '', work);
    } else if (p === 0 && onProjectsPage()) {
      if (history.state?.fromCover) history.back();
      else history.replaceState(null, '', home);
    }
  }

  useLayoutEffect(() => {
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const align = () => {
      scrollToSheet(onProjectsPage(), true);
      handleScroll();
    };
    align();

    let disposed = false;
    let unmount;
    loadImage(artwork).then(image => {
      if (!disposed) unmount = mount(root.current, image, controller.current);
    }).catch(error => console.error('Could not load the hands artwork.', error));

    const followLocation = () => scrollToSheet(onProjectsPage());
    const keyboard = event => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      if (event.target.closest('.entries') && event.key !== 'Escape') return;
      const down = ['ArrowDown', 'PageDown', 'End'].includes(event.key) ||
        (event.key === ' ' && !event.target.closest('a'));
      const up = ['ArrowUp', 'PageUp', 'Home', 'Escape'].includes(event.key);
      if ((down && !onProjectsPage()) || (up && onProjectsPage())) {
        event.preventDefault();
        scrollToSheet(down);
      }
    };
    window.addEventListener('resize', align);
    window.addEventListener('popstate', followLocation);
    window.addEventListener('keydown', keyboard);
    return () => {
      disposed = true;
      unmount?.();
      history.scrollRestoration = restoration;
      window.removeEventListener('resize', align);
      window.removeEventListener('popstate', followLocation);
      window.removeEventListener('keydown', keyboard);
    };
  }, []);

  useLayoutEffect(() => {
    document.title = active ? name + ' — Projects' : name;
  }, [active]);

  return (
    <main ref={root} className="stage parting" tabIndex={0}
      aria-label="Hover over the hands or drag to reveal their color. Use the arrow keys to explore.">
      <canvas className="fresco" aria-hidden="true" />
      <Header goHome={event => navigate(event, false)} />
      <div className="paper-scroll" ref={scroller} onScroll={handleScroll}>
        <div className="sheet cover">
          <a className="cue" href={work} onClick={event => navigate(event, true)} inert={active}>
            Scroll <Arrow direction="down" />
          </a>
        </div>
        <div className="sheet archive">
          <Projects active={active} />
          <a className="cue return" href={home} onClick={event => navigate(event, false)} inert={!active}>
            Back <Arrow direction="up" />
          </a>
        </div>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Portfolio />);
