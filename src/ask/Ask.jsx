import { Answer } from './Answer.jsx';
import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { projects } from '../content.js';
import { model } from './config.js';
import { CallChip, chipProgress, Glyph, Tea } from './CallChip.jsx';
import * as ask from './store.js';
import './ask.css';

const starters = ['What is Timor working on?', 'What is ' + projects[0].short + '?'];
const plain = text => text.replace(/\*\*|__|\x60/g, '');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// Streaming a new token only changes the last turn. Keep older answers and
// their project links intact even in long conversations on slower devices.
const Message = memo(function Message({ turn: { role, content }, live }) {
  return (
    <li className={role}>
      <span className="sr-only">{role === 'user' ? 'You' : 'Assistant'} </span>
      {!content && live ? <span className="thinking" role="status">
        <i/><i/><i/><span className="sr-only">Writing a reply</span>
      </span> :
        <p>{role === 'user' ? content : <Answer text={plain(content)} />}{live && <span className="caret" />}</p>}
    </li>
  );
});

function Messages({ turns, busy, fault, send }) {
  const log = useRef(null);
  const height = useRef(0);
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);

  // The viewport is bottom-anchored. It contains one chronological list,
  // so newer content grows upward without fighting a visitor reading history.
  function measure() {
    const box = log.current;
    const below = Math.max(0, -box.scrollTop);
    setAbove(box.scrollHeight - box.clientHeight - below > 2);
    setBelow(below > 12);
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(log.current);
    return () => observer.disconnect();
  }, []);
  // Jump to each new question, then let the visitor scroll during the reply.
  useLayoutEffect(() => { log.current.scrollTop = 0; }, [turns.length]);
  useLayoutEffect(() => {
    const box = log.current;
    // In a reversed column new lines move the top of the history upward.
    // Compensate only when someone has scrolled away from the latest turn.
    if (box.scrollTop < -12) box.scrollTop -= box.scrollHeight - height.current;
    height.current = box.scrollHeight;
    measure();
  }, [turns, fault]);

  return (
    <div className="message-window">
      <div className="transcript" ref={log} onScroll={measure} data-above={above}
        tabIndex={above || below ? 0 : -1} aria-label="Conversation">
        {turns.length ? (
          <ol className="turns" role="log" aria-relevant="additions text" aria-busy={busy}>
            {turns.map((turn, i) =>
              <Message key={i} turn={turn} live={busy && i === turns.length - 1} />)}
            {fault && <li className="fault">Reply interrupted. Please try again.</li>}
          </ol>
        ) : (
          <div className="starters">
            {starters.map(question => (
              <button type="button" key={question} onClick={() => send(question)}>
                {question}<Glyph kind="go" />
              </button>
            ))}
          </div>
        )}
      </div>
      {below && <button type="button" className="latest" aria-label="Jump to latest message"
        onClick={() => { log.current.scrollTop = 0; measure(); }}><Glyph kind="enter" /></button>}
    </div>
  );
}

function ChatTools({ state, close }) {
  const { turns, speed, gpu, busy, phase } = state;
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4500);
    return () => clearTimeout(timer);
  }, [confirm]);
  return (
    <div className="chat-tools">
      <span className="model" title="Runs locally. Answers may be inaccurate.">
        <Tea />
        <span className="model-copy">
          <span className="model-name">{model.name}</span>{' '}
          {phase === 'ready' && <span className="accelerator">running on your {gpu || 'CPU'}</span>}
        </span>
      </span>
      <div className="utilities">
        {confirm && !busy ? (
          <div className="confirm">
            <button type="button" onClick={() => { ask.clear(); setConfirm(false); }}>Clear chat</button>
            <button type="button" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        ) : <>
          {speed > 0 && <span className="rate" title="Generated tokens per second">
            {speed.toFixed(1)} <span aria-hidden="true">TPS</span><span className="sr-only">tokens per second</span>
          </span>}
          {!!turns.length && <button type="button" className="tool" aria-label="Clear conversation"
            title="Clear conversation" disabled={busy} onClick={() => setConfirm(true)}><Glyph kind="clear" /></button>}
          <button type="button" className="tool" aria-label="Close chat" title="Close chat (Esc)"
            onClick={close}><Glyph kind="close" /></button>
        </>}
      </div>
    </div>
  );
}

export function Ask({ active, requested, toggle, onQuestion, control }) {
  const state = useSyncExternalStore(ask.subscribe, ask.snapshot);
  const { phase, busy } = state;
  const [invited, setInvited] = useState(false);
  const [draft, setDraft] = useState('');
  const dock = useRef(null);
  const button = useRef(null);
  const field = useRef(null);
  const wasOpen = useRef(false);
  const open = requested && invited;
  const ready = phase === 'ready';
  const progress = chipProgress(state);

  // The progress contour lives on the same dot grid as the waves. The DOM
  // only supplies the text, pointer target and accessible progress value.
  useLayoutEffect(() => {
    control.download = progress;
    control.update?.();
  }, [control, progress]);

  // Leave the successful check visible briefly. A direct visit to /ask/
  // starts the hand turn as soon as chat is available.
  useEffect(() => {
    if (!ready || invited) return;
    const rect = dock.current.getBoundingClientRect();
    if (active && !reduce.matches) {
      control.ripple?.(rect.left + rect.width/2, rect.top + rect.height/2, rect.width, rect.height);
    }
    const timer = setTimeout(() => setInvited(true), reduce.matches ? 0 : 1000);
    return () => clearTimeout(timer);
  }, [ready, invited, control, active]);

  useLayoutEffect(() => {
    control.chat = open;
    control.update?.();
    if (active && open && ready && !wasOpen.current) field.current?.focus({ preventScroll: true });
    if (!open && wasOpen.current) {
      // A swipe should not transfer the text field's focus ring to the prompt.
      if (active && !control.dismissedByScroll) button.current?.focus({ preventScroll: true });
      control.dismissedByScroll = false;
    }
    if (!active && dock.current?.contains(document.activeElement)) document.activeElement.blur();
    wasOpen.current = open && ready;
  }, [open, ready, active, control]);

  useLayoutEffect(() => {
    if (!field.current || CSS.supports('field-sizing', 'content')) return;
    const area = field.current;
    area.style.height = 'auto';
    area.style.height = area.scrollHeight + 'px';
  }, [draft, open, ready]);

  // Allow long accelerator names to wrap above the software keyboard.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const panel = dock.current.parentElement;
    if (!open || !viewport || !active) return;
    const tools = panel.querySelector('.chat-tools');
    function fit() {
      panel.style.setProperty('--visible-top', viewport.offsetTop + 'px');
      panel.style.setProperty('--visible-bottom', (viewport.offsetTop + viewport.height) + 'px');
      panel.style.setProperty('--tools-room', Math.max(49, tools.offsetHeight + 10) + 'px');
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(tools);
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      observer.disconnect();
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      panel.style.removeProperty('--visible-top');
      panel.style.removeProperty('--visible-bottom');
      panel.style.removeProperty('--tools-room');
    };
  }, [open, active]);

  function send(text) {
    if (!text || busy || !ready) return;
    setDraft('');
    ask.send(text);
    onQuestion();
    field.current.focus({ preventScroll: true });
  }
  function keys(event) {
    if (event.key === 'Escape' && busy) {
      event.preventDefault();
      ask.stop();
    }
    if (event.target === field.current && event.key === 'Enter' && !event.shiftKey &&
        !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft.trim());
    }
  }

  return (
    <section className="ask" data-open={open} aria-label="Ask about Timor" inert={!active} onKeyDown={keys}>
      {open && (ready || state.turns.length > 0) &&
        <Messages turns={state.turns} busy={busy} fault={ready && state.fault} send={send} />}
      <div className="ask-dock" ref={dock} data-glow={ready && !invited}>
        {ready && invited && <>
          <span className="ask-rim" aria-hidden="true" />
          <Tea />
        </>}
        {(!invited || !ready) ? <CallChip state={state} retry={ask.retry} /> : !open ?
          <button ref={button} type="button" className="ask-launch" onClick={() => toggle(true)}>
            <span className="ask-label">Ask about Timor</span>
            <span className="send-mark"><Glyph kind="enter" /></span>
          </button> :
          <form className="composer" onSubmit={event => { event.preventDefault(); send(draft.trim()); }}>
            <textarea ref={field} value={draft} onChange={event => setDraft(event.target.value)}
              rows={1} maxLength={400} aria-label="Message"
              enterKeyHint="send" autoComplete="off" />
            {busy ? (
              <button key="stop" className="send-mark stop" type="button" aria-label="Stop generating"
                title="Stop generating (Esc)" onClick={() => {
                  ask.stop();
                  field.current?.focus({ preventScroll: true });
                }}>
                <Glyph kind="stop" />
              </button>
            ) : (
              <button key="send" className="send-mark" aria-label="Send" disabled={!draft.trim()}>
                <Glyph kind="enter" />
              </button>
            )}
          </form>}
      </div>
      {open && <ChatTools state={state} close={() => toggle(false)} />}
    </section>
  );
}
