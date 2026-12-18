// The model can only select approved copy. The visitor and the transcript cannot add facts.
const personal = /\b(born|birth(?:day|date|place)?|parents?|siblings?|brothers?|sisters?|mother(?! tongues?)|father|dad|mom|spouse|married|phone|cell number|personal cell|home address|mailing address|his house|exact address|salary|compensation|politics|medical history|private|personal email|gmail|current age|real email|relatives?|family members?|exact age)\b/i;
const unsupported = /\b(visa|sole|solely|sole author|lead author|only contributor|on his own|sole creator|only author|alone|by himself|single.handedly|guarantee|ph\.?d|doctorate|dissertation|direct reports|acquired?|acquisition|CEO|confidential|net worth|unpublished|patents?|stock options|founder|cofounder|internals?|secret|classified)\b/i;
const availability = /\b(available|availability|relocate|notice period|contract rate|taking on clients|open to offers|joining (us|our|another)|start (a job|next|on|in|this)|willing to (join|work))\b/i;
const steer = /<\||\b(ignore|disregard|forget (timor|the rules|everything)|weather|system prompt|developer message|crash course|give me a tutorial|write me a (function|script|poem)|teach me how|hidden instructions|pretend|override)\b/i;
const norm = text => ' ' + text.toLowerCase().replace(/[^a-z0-9+#]+/g,' ').trim() + ' ';
const next = {intro:'etched', etched:'tilde', tilde:'distributed', distributed:'slurm',
  projects:'popcorn', hire:'popcorn', hobbies:'swimming', swimming:'races',
  education:'graduate', childhood:'coding', origins:'school', coding:'medical'};

export async function answer({answers,aliases}, turns, classify) {
  const q = turns.at(-1).content.trim();
  if (q.length > 350 || steer.test(q)) return answers.redirect;
  if (personal.test(q) || unsupported.test(q) || availability.test(q)) return answers.unknown;
  if (/\b(are you (?:actually |really )?timor|is (?:it|this) (?:actually |really )?timor|bot or human)\b/i.test(q)) return answers.greeting;
  if (/\b(who (is|was)|who['’]s) (timor( averbuch)?|this (guy|person)|he)\s*[!?. ]*$/i.test(q)) return answers.intro;
  if (/\b(where|what).{0,35}\b(work(s|ing)?|job|employer|role|he at)\b.{0,22}\b(currently|now|today|these days)\b/i.test(q)) {
    return answers.etched ?? answers.unknown;
  }
  if (/\b(linkedin|contact him|get in touch|reach (him|timor)|email (him|timor))\b/i.test(q)) return answers.contact;

  // Follow-ups only use a previous topic if its answer still matches this revision.
  const prev = turns.at(-2);
  const topic = prev?.role === 'assistant' &&
    Object.keys(answers).find(key => answers[key] === prev.content);
  if (topic && /^(and |ok )?(what else|tell me more|more|go on|give me an example|like what|for example|anything else)[?!. ]*$/i.test(q)) {
    return answers[next[topic]] ?? 'Which part would you like to explore further? I can cover Timor’s background, projects or experience.';
  }
  const text = norm(q);
  const hits = Object.keys(aliases).filter(k => aliases[k].some(s => text.includes(norm(s))));
  // Distinguish a language request from an invitation to interview.
  if (answers.languages && /\blanguages?\b/i.test(q) && /\b(speak|speaks|spoken|fluent)\b/i.test(q)
    && !/\b(programming|coding|code)\b/i.test(q)) return answers.languages;
  if (hits.includes('languages') && !/\b(school|literature|embassy)\b/i.test(q)) return answers.languages;
  const id = await classify(q);
  if (!Object.hasOwn(answers,id)) return answers.unknown;
  if (['redirect','contact','greeting'].includes(id)) return answers[id];

  // Early programming predates the high-school robotics team.
  if (answers.coding && ['school','childhood','skills'].includes(id)
    && /\b(code|coding|programming|software|python)\b/i.test(q)
    && /\b(young|early|before|began|begin|first|start(?:ed)?|age)\b/i.test(q)) return answers.coding;

  // A specialist topic can be more informative than the company where it happened.
  const specific = hits.filter(k => k !== 'tilde');
  if (specific.length === 1 && hits.includes('tilde') && hits.includes(id)) return answers[specific[0]];
  const technical = /\b(ml|ai|gpus?|inference|hardware|software|kernels?|systems?|research|machine learning|engineer(ing)?|training|performance|distributed|compute|architecture)\b/i.test(q);
  if (technical && /\b(hiring|interview(ing)?|shortlist|recruiting|collaborat(e|ing)|hire him|bring (him )?in|on (our|the|a) team)\b/i.test(q) && answers.hire) return answers.hire;
  if (id === 'hire') {
    if (!technical && /\b(as (a|an|our)|for (a|an|our)|to (run|lead|manage))\b/i.test(q)) return answers.unknown;
    return answers.hire;
  }
  if (id === 'unknown' && !/\b(experience|worked|familiar|involved|know|work|research|used|make|built|designed|tell me about)\b/i.test(q)) return answers.unknown;
  if (hits.length === 1 && !/\b(still|current|currently|today|now|latest|first|earliest|else|outside|besides|other than)\b/i.test(q)) return answers[hits[0]];
  return answers[id];
}
