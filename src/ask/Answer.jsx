import { contacts, projects } from '../content.js';

const destinations = new Map([
  ...contacts.filter(([name]) => name === 'LinkedIn' || name === 'Email'),
  ...projects.map(p => [p.short, p.post ?? p.href]),
]);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const links = new RegExp('\\b(' + [...destinations.keys()].map(escape).join('|') + ')\\b', 'g');

export function Answer({text}) {
  return text.split(links).map((part,i) => i % 2
    ? <a href={destinations.get(part)} key={i} target="_blank" rel="noopener noreferrer"
        style={{textDecoration:'underline', textUnderlineOffset:3, color:'inherit'}}>{part}</a>
    : part);
}
