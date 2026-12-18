import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadImage, mount } from './art.js';
import { name, contacts, projects, formatDate } from './content.js';
import { ResourceLinks } from './ResourceLinks.jsx';
import { Arrow } from './Arrow.jsx';
import { Ask } from './ask/Ask.jsx';
import { preload } from './ask/store.js';
import { watchChatBack } from './chat-back.js';
import { startAnalytics } from './analytics.js';
import './style.css';

const artwork = document.querySelector('link[as="image"]').href;
const offline = artwork.startsWith('data:');
const home = offline ? '#' : new URL('../', artwork).pathname;
const work = offline ? '#work' : home + 'work/';
const chat = home + 'ask/';
const conversation = home + 'chat/';
const currentPath = () => location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
function page() {
  if (offline) return location.hash === work ? 'work' : 'home';
  const path = currentPath();
  return path === work ? 'work' : path === chat || path === conversation ? 'ask' : 'home';
}

// A shared URL or a reload opens the composer. Only a new question enters
// the conversation view. Keep Back working with a single history entry.
if (!offline && currentPath() === conversation) history.replaceState(history.state, '', chat);
function startConversation() {
  if (currentPath() === chat) history.replaceState(history.state, '', conversation);
}
const initial = page();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const external = { target: '_blank', rel: 'noopener noreferrer' };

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
  const [active, setActive] = useState(initial === 'work');
  const [away, setAway] = useState(active);
  const [asking, setAsking] = useState(initial === 'ask' ||
    (initial === 'work' && history.state?.cover === 'ask'));
  const controller = useRef({ progress: Number(active), chat: false });

  function toggleChat(open) {
    setAsking(open);
    if (open && page() === 'home') history.pushState({ fromHome: true }, '', chat);
    if (!open && page() === 'ask') {
      if (history.state?.fromHome) history.back();
      else history.replaceState(null, '', home);
    }
  }

  function scrollToSheet(showWork, instant = false) {
    const box = scroller.current;
    box.scrollTo({
      top: showWork ? box.scrollHeight - box.clientHeight : 0,
      behavior: instant || reducedMotion.matches ? 'instant' : 'smooth'
    });
  }

  function navigate(event, toWork = false) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (!toWork && page() === 'ask') toggleChat(false);
    else scrollToSheet(toWork);
  }

  function handleScroll() {
    const box = scroller.current;
    const end = Math.max(1, box.scrollHeight - box.clientHeight);
    const p = box.scrollTop <= 1 ? 0 : box.scrollTop >= end - 1 ? 1 : box.scrollTop / end;
    root.current.style.setProperty('--p', String(p));
    controller.current.scroll = p;
    controller.current.progress = reducedMotion.matches ? Number(p > .5) : p * p * (3 - 2 * p);
    controller.current.update?.();
    setActive(p > .5);
    setAway(p > .04);

    // Record which cover the visitor came from. A partial swipe is reversible.
    const here = page();
    if (offline) {
      if (p === 1 && here !== 'work') location.hash = 'work';
      if (p === 0 && here === 'work') location.hash = '';
    } else if (p === 1 && here !== 'work') {
      history.pushState({ cover: here }, '', work);
    } else if (p === 0 && here === 'work') {
      if (history.state?.cover) history.back();
      else history.replaceState(null, '', home);
    }
  }

  useLayoutEffect(() => {
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const align = () => {
      scrollToSheet(page() === 'work', true);
      handleScroll();
    };
    align();

    let disposed = false;
    let unmount;
    loadImage(artwork).then(image => {
      if (!disposed) unmount = mount(root.current, image, controller.current);
    }).catch(error => console.error('Could not load the hands artwork.', error));

    const followLocation = () => {
      const to = page();
      if (to !== 'work') setAsking(to === 'ask');
      scrollToSheet(to === 'work');
    };
    const keyboard = event => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      if (event.key === 'Escape' && page() === 'ask') {
        event.preventDefault();
        toggleChat(false);
        return;
      }
      if (event.target.closest('.entries, .ask') && event.key !== 'Escape') return;
      const down = ['ArrowDown', 'PageDown', 'End'].includes(event.key) ||
        (event.key === ' ' && !event.target.closest('a,button'));
      const up = ['ArrowUp', 'PageUp', 'Home', 'Escape'].includes(event.key);
      if ((down && page() !== 'work') || (up && page() === 'work')) {
        event.preventDefault();
        scrollToSheet(down);
      }
    };
    const stopChatBack = watchChatBack(scroller.current,
      () => controller.current.chat && page() === 'ask', () => {
        controller.current.dismissedByScroll = true;
        toggleChat(false);
      });
    window.addEventListener('resize', align);
    window.addEventListener('popstate', followLocation);
    window.addEventListener('keydown', keyboard);
    return () => {
      disposed = true;
      unmount?.();
      stopChatBack();
      history.scrollRestoration = restoration;
      window.removeEventListener('resize', align);
      window.removeEventListener('popstate', followLocation);
      window.removeEventListener('keydown', keyboard);
    };
  }, []);

  useLayoutEffect(() => {
    document.title = active ? name + ' — Projects' : asking ? name + ' — Ask' : name;
  }, [active, asking]);

  return (
    <main ref={root} className="stage parting" tabIndex={0}
      aria-label="Hover over the hands or drag to reveal their color. Use the arrow keys to explore.">
      <canvas className="fresco" aria-hidden="true" />
      <Header goHome={event => navigate(event)} />
      <div className="paper-scroll" ref={scroller} onScroll={handleScroll}>
        {!offline && <div className="ask-anchor">
          <Ask active={!away} requested={asking} toggle={toggleChat}
            onQuestion={startConversation} control={controller.current} />
        </div>}
        <div className="sheet cover">
          <a className="cue" href={work} onClick={event => navigate(event, true)} inert={active}>
            Scroll <Arrow direction="down" />
          </a>
        </div>
        <div className="sheet archive">
          <Projects active={active} />
          <a className="cue return" href={asking ? chat : home} onClick={event => navigate(event)} inert={!active}>
            Back <Arrow direction="up" />
          </a>
        </div>
      </div>
    </main>
  );
}

// Begin checking the local cache and obtaining the model immediately, in
// parallel with the artwork. The portable HTML file has no WASM server.
if (!offline) preload();
createRoot(document.getElementById('root')).render(<Portfolio />);
if (!offline && import.meta.env.PROD) startAnalytics(window);
