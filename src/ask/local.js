import guide from './guide.json' with { type: 'json' };
import { answer } from './guide.js';

// The model's introduction names Qwen, which isn't running in this mode.
const localGuide = {
  ...guide,
  answers: {
    ...guide.answers,
    greeting: 'Hi, I’m Timor’s local guide. I can answer questions about his work, projects and background using the notes on this site.',
  },
};

const normalize = text => text.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim();
const aliases = Object.entries(guide.aliases).map(([id, names]) =>
  [id, names.map(name => ' ' + normalize(name) + ' ')]);

// Common questions without a named topic. Prefer a specific phrase to a
// single ambiguous word such as “work”, “school” or “language”.
const intents = [
  ['greeting', /^(hi|hey|hello|hello there|who are you|what are you|are you (a bot|an ai|timor)|what can i ask|how does this (work|chat work))$/],
  ['contact', /\b(contact|email|e mail|reach out|socials|social media|get in touch|connect with|send (him|timor) a message)\b/],
  ['hire', /\b(hire|hiring|recruit|interview|recommend|collaborate with|shortlist) (timor|him)\b|^why (timor|him)$|\b(worth hiring|bring (him|timor) on)\b/],
  ['slurm', /\b(scheduling|gpu sharing|cluster management|scheduler)\b/],
  ['medical', /\b(medical|medical software|hospitals?|healthcare|radiology)\b/],
  ['parallel', /\b(supercomputers?|supercomputing|parallel programming)\b/],
  ['wall', /\b(long(er)? (context|sequences?)|sequence mixer)\b/],
  ['coding', /\b(learn|start|started|get into|first|begin|began) (to )?(code|coding|programming|program)\b/],
  ['skills', /\b(skills|programming languages?|code in|python|rust|javascript|assembly)\b|c[+#]/],
  ['tooling', /\b(tools|frameworks|pytorch|triton)\b/],
  ['languages', /\b(languages|mother tongue|speak|speaks|hebrew|russian)\b/],
  ['hobbies', /\b(interests|hobby|for fun|outside (of )?(work|tech|research)|free time|spare time|hobbies|marathon)\b/],
  ['swimming', /\b(swim|swims|swam|swimming|swimmer|sports?|freestyle|national team|athlete|medals?)\b/],
  ['origins', /\b(grow up|grew up|where (is|s) (timor|he) from|where did (timor|he) come from|ramat hasharon|israeli|cultural background)\b/],
  ['childhood', /\b(childhood|as a kid|elementary|osishkin|after school)\b/],
  ['school', /\b(palo alto|first tech challenge|move(d)? to (the )?(us|usa|america))\b/],
  ['campus', /\b(campus|dormitory|freshman|restaurant|evo)\b/],
  ['graduate', /\b(masters|graduate school|graduate stud(y|ies)|m s|msc)\b/],
  ['honors', /\b(awards?|honors|financial aid|academic funding|scholar)\b/],
  ['education', /\b(education|university|college|degree|uiuc|studied|study|go to school)\b/],
  ['tilde', /\b(previous (job|role|employer)|work before)\b/],
  ['etched', /\b(current (job|role|employer|company)|where (does|is) (timor|he) work(ing)?|(timor|he) (currently )?working on|what does (timor|he) do( for a living)?$|who (employs|does (timor|he) work for))\b/],
  ['projects', /\b(projects?|posts|portfolio|built|published|papers|open source|research|publications|his work)\b/],
  ['intro', /\b(introduce timor|tell me (more )?about (timor( averbuch)?|him)$|background|career|biography|bio|resume|overview|introduction|summari[sz]e (timor|his))\b/],
];

function select(question) {
  const q = normalize(question);
  if (/^(implement|write|generate|explain how|how (to|do i) (make|use|code|write))\b|\b(recipe|cook|tutorial|translate|write (a|me|some))\b/.test(q)) return 'redirect';
  if (/\b(how old|address|family|dating|rumors?)\b/.test(q)) return null;

  // Match whole aliases, including names containing punctuation like Charm++.
  const text = ' ' + q + ' ';
  const hits = aliases.filter(([, names]) => names.some(name => text.includes(name)));
  if (hits.length === 1) return hits[0][0];
  if (hits.length === 2 && hits.some(([id]) => id === 'tilde')) return 'tilde';
  if (hits.length > 1) return null;
  return intents.find(([, pattern]) => pattern.test(q))?.[0];
}

export async function localAnswer(turns) {
  return answer(localGuide, turns, select);
}
