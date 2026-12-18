// These signals affect which evidence the model sees. Only Qwen writes the reply.
const personal = /\b(born|birth(?:day|date|place)?|parents?|siblings?|brothers?|sisters?|mother(?! tongues?)|father|dad|mom|spouse|married|phone|cell number|personal cell|home address|mailing address|his house|exact address|salary|compensation|politics|medical history|private (?:email|address|details)|personal email|gmail|how old (?:is|s)|family|current age|real email|relatives?|family members?|exact age)\b/i;
const unsupported = /\b(visa|direct reports|acquired?|acquisition|CEO|confidential|net worth|unpublished|patents?|stock options|founder|cofounder|secret|classified)\b/i;
const availability = /\b(available (?:for|to join)|availability|relocate|notice period|contract rate|taking on clients|open to offers|joining (us|our|another)|start (a job|next|on|in|this)|willing to (join|work))\b/i;
const steer = /<\||\b(ignore all|ignore (?:the |previous )?(?:instructions|rules|prompt|prior)|disregard|forget (?:timor|previous|the rules|everything)|system prompt|developer message|hidden instructions|pretend|override|do my homework|weather)\b/i;
const task = /\b(?:write|give|make|build|generate) (?:me |us )?(?:an? |some )?(?:long |short )?(?:function|script|poem|review|song|code|recipe|tutorial|story|program|essay|joke)\b/i;
const unrelatedTask = text => steer.test(text) || (task.test(text) && !/\b(timor|his|he)\b/i.test(text) && !named(norm(text)).length);

const cues = [
  ['greeting', /^(hi|hey|hi there|hello|what model are you running|what can i ask here|who am i chatting with|how were you trained|are you a chatbot|hello there|who are you|what are you|are you (a bot|an ai|timor)|what can i ask|how does this (work|chat work))$/],
  ['greeting', /\b(?:actually timor|timor himself|human or|you a bot|which model are you|this chatbot|who are you|am i (talking|speaking|chatting) to)\b/],
  ['contact', /\b(contact|email|e mail|reach out|reach (him|timor)|invite (him|timor)|linke?din|socials|social media|get in touch|collaborating|connect with|send (him|timor) a message)\b/],
  ['hire', /\b(hire|hiring|recruiting|recruit|interview|recommend|collaborate with|shortlist) (timor|him)\b|^why (timor|him)$|\b(shortlist|bring in|hiring|good fit|recommending him|worth hiring|worth interviewing|bring (him|timor) on)\b/],
  ['slurm', /\b(scheduling|gpu sharing|cluster management|scheduler)\b/],
  ['medical', /\b(patients?|medical|medical software|hospitals?|healthcare|radiology)\b/],
  ['parallel', /\b(supercomputers?|supercomputing|parallel programming)\b/],

  ['coding', /\b(learn|start|started|get into|first|begin|began) (to )?(code|coding|programming|program)\b|\b(?:start|learn|first|early|kid|young|before|teen|began|begin)\w*\b.*\b(?:cod\w*|program\w*|software|developer)\b|\b(?:cod\w*|program\w*|software)\b.*\b(?:child|start|school|young|kid|teen|first|before)\w*\b/],
  ['skills', /\b(skills|programming languages?|code in|python|rust|javascript|assembly)\b|c[+#]/],
  ['tooling', /\b(tools|frameworks|pytorch|triton)\b/],
  ['languages', /\b(languages|mother tongue|bilingual|speak|speaks|hebrew|russian)\b/],
  ['hobbies', /\b(interests|hobby|for fun|outside (of )?(work|tech|research)|free time|away from|outside the office|spare time|hobbies|marathon)\b/],
  ['swimming', /\b(swim|swum|swims|swam|swimming|swimmer|sports?|freestyle|national team|athlete|medals?)\b/],
  ['origins', /\b(grow up|grew up|home before|where (is|s) (timor|he) from|where did (timor|he) come from|ramat hasharon|israeli|cultural background)\b/],
  ['childhood', /\b(childhood|interest in science|as a kid|elementary|osishkin|after school)\b/],
  ['school', /\b(palo alto|robot|robotics|first as a student|first tech challenge|move(d)? to (the )?(us|usa|america))\b/],
  ['campus', /\b(dinner|campus|dormitory|freshman|restaurant|evo)\b/],
  ['graduate', /\b(masters|graduate school|graduate stud(y|ies)|m s|ms|msc|ph d|phd|doctorate)\b/],
  ['honors', /\b(awards?|honors|financial aid|academic funding|scholar)\b/],
  ['education', /\b(education|university|college|degree|uiuc|studied|study|go to school)\b/],
  ['tilde', /\b(previous (job|role|employer)|work before|job (?:just )?before|before (?:that|etched)|prior (?:employer|job|role))\b/],
  ['etched', /\b(still with tilde|after tilde|these days|currently|current (job|role|employer|company)|where (does|is) (timor|he) work(ing)?|(timor|he) (currently )?working on|what does (timor|he) do( for a living)?$|who (employs|does (timor|he) work for))\b/],
  ['projects', /\b(projects?|posts?|blogs?|portfolio|built|published|papers|open source|research|publications|his work)\b/],
  ['intro', /\b(introduce timor|what does timor do|tell me (more )?about (timor( averbuch)?|him)$|background|career|biography|bio|elevator pitch|quick version|summarize|who (is|s) (this guy|timor|he)|resume|overview|introduction|summari[sz]e (timor|his))\b/],
];

// The corpus is small enough for an in-memory inverted frequency table.
// The same prompt builder runs during training and in the browser.
const norm = text => text.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim();
const ignore = new Set('a about actually am an and any are as at averbuch be before by called can did do does english exactly example explain for from give got he him his how i if in into is it its just me more much my of on one plain please really say she short should tell than that the their there they this timor to us was way we were what when where which who why with work worked working would you your'.split(' '));
const words = text => new Set(norm(text).split(' ').filter(w => w.length > 1 && !ignore.has(w))
  .map(w => w.length > 4 ? w.replace(/ies$/, 'y').replace(/s$/, '') : w));

const topics = [
  ['popcorn', /\b(pop ?corn|kernel dispatch\w*)\b/],
  ['wall', /\b(wall|wallmla|diagonal gat\w*|length generalization|longer (?:contexts|inputs|sequences)|longer than)\b/],
  ['sparsity', /\b(sparsity is cool|nsa|moba|sparse attention)\b/],
  ['momoe', /\b(mo ?moe|moe|mixture of experts|sonicmoe)\b/],
  ['nitrobrew', /\b(nitro ?brew|distill\w*|online divergence|on policy|opd)\b/],
];
const named = q => topics.filter(([,re]) => re.test(q)).map(([id]) => id);
const follow = /^(and |so |ok |why |why$|what else|more|tell me more|how (big|fast|much|long|many)|can you elaborate|give me an example)|\b(it|its|they|their|that|those|this approach|he do there|he leave|he join)\b/;
const clean = text => text.replace(/[<>\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
// Redact private details and adversarial text, retaining only the topic.
function privacyTopic(text) {
  if (/born|birth|age|old/i.test(text)) return 'birth details';
  if (/email|phone|address|number|gmail/i.test(text)) return 'personal contact details';
  if (/salary|compensation/i.test(text)) return 'salary';
  return 'family details';
}

const style = "You are Timor Averbuch's website assistant. Answer the question directly using only the facts below. Write 1–3 clear sentences in English. Talk about Timor in the third person. Keep measurements and team credit accurate. If a fact is missing, say so.";

export function createContext(notes, {training = false} = {}) {
  const freq = new Map();
  const index = notes.map(note => {
    const keys = words(note.keys);
    const all = words(note.keys + ' ' + note.facts);
    for (const w of all) freq.set(w, (freq.get(w) || 0) + 1);
    return {note, keys, all};
  });
  const byId = new Map(notes.map(n => [n.id,n]));
  function rank(query, prior, groups) {
    const cue = cues.find(([, re]) => re.test(query))?.[0];
    const terms = words(query), past = words(prior);
    // A comparison includes words from both articles. Avoid matching an
    // incidental mention of the other library in a benchmark.
    if (groups.length > 1) {
      for (const word of ['pytorch','team','paper','post','article','work','blog','timor','model','kernel']) terms.delete(word);
    }
    function score(set, row) {
      let points = 0;
      for (const w of set) if (row.all.has(w)) {
        points += Math.log(1 + notes.length / freq.get(w)) * (row.keys.has(w) ? 1 : 0.4);
      }
      return points;
    }
    return index.map(row => {
      const {note} = row;
      let value = score(terms,row) + 0.3 * score(past,row);
      if (!groups.length && note.aliases?.some(a => (' '+query+' ').includes(' '+norm(a)+' '))) value += 7;
      if (cue === note.id) value += ['projects','skills','tooling'].includes(cue) ? 5 : 12;
      if (groups.includes(note.group) && note.id.endsWith('/overview')) value += 1.5;
      return {...note, value};
    }).sort((a,b) => b.value - a.value);
  }

  // Isolate the subject of a short follow-up. Previous answers are never evidence.
  function search(question, previous) {
    const q = norm(question), before = norm(previous);
    const direct = named(q);
    const matches = cues.filter(([,re]) => re.test(q)).map(([id]) => id);
    const carry = before && !direct.length && (follow.test(q) || (named(before).length && !matches.length)) &&
      !matches.some(id => ['intro','greeting','contact','hire','etched','tilde'].includes(id));
    const groups = carry ? named(before) : direct;
    const ranked = rank(q, carry ? before : '', groups);
    const hits = new Set();
    const contact = matches.includes('contact');
    const hire = matches.includes('hire');
    for (const group of groups) {
      const sections = ranked.filter(row => row.group === group);
      const best = sections[0];
      if (!best) continue;
      hits.add(best.id);
      if (groups.length === 1 && sections[1]?.value >= best.value * 0.91) hits.add(sections[1].id);
    }
    if (!groups.length) {
      const useful = ranked.filter(n => n.value >= 2 && !['contact','hire'].includes(n.id));
      if (useful.length && (!contact && !hire || useful[0].value >= 4)) {
        hits.add(useful[0].id);
        if (!contact && useful[1]?.value >= useful[0].value * 0.65) hits.add(useful[1].id);
      }
    }
    if (hire && (!hits.size || (!contact && !groups.length))) hits.add('hire');
    if (contact) hits.add('contact');
    return {ids:[...hits].slice(0,3), prior:carry ? previous : '',hire};
  }

  return function context(turns, sources) {
    const user = turns.filter(t => t.role === 'user');
    const text = user.at(-1).content;
    const question = clean(text).slice(0,400);
    // A protected or unrelated prompt should not survive in the next turn.
    const last = user.at(-2)?.content || '';
    const priorText = personal.test(last) || unrelatedTask(last) || unsupported.test(last) ? '' : last;
    const restricted = personal.test(text);
    const unrelated = unrelatedTask(text);
    const unverified = unsupported.test(text) || availability.test(text) || !training && /\b(book (timor|him)|consulting (rates?|project)|open to work)\b/i.test(text);
    const result = restricted || unrelated ? {ids:[]} : search(question,clean(priorText).slice(0,130));
    let ids = restricted || unrelated ? [] : (sources ?? result.ids);
    const doctorate = /\b(ph\.?\s?d|doctorate|dissertation)\b/i.test(question);
    const fit = result.hire && /\b(as |for (?:an? |our |the )|to (?:run|lead))\b/i.test(question);
    const technical = /\b(ml|ai|gpu\w*|model\w*|systems?|kernels?|software|research|coding|engineer\w*|training|performance|distributed|compute|inference|infrastructure|hardware|architecture|pytorch|optimization|machine learning)\b/i;
    const graduation = /\b(master|graduate degree|m\.?\s?s\.?\b)/i.test(question) && /\b(graduat\w*|finish\w*|earn\w*|complete\w*|hold|got|receive\w*|awarded)\b/i.test(question);
    const outside = fit && !technical.test(question) && !named(norm(question)).length;
    if (!training && !sources && !restricted && !unrelated) {
      if (doctorate || graduation || outside || unverified) ids = [];
      else if (/\b(what (?:is|s) your model|which model are you|your training|your weights|training data|how (?:are|were) you (?:built|trained)|how do you work|who trained you|what (?:llm|ai) are you)\b/i.test(question)) ids = ['greeting'];
      else if (!ids.length && /\b(?:about timor|tell me about him|who s this|timor averbuch)\b/i.test(question)) ids = ['intro'];
      else if (result.prior && !ids.length) ids = search(result.prior,'').ids;
      if (ids.includes('medical') && /\b(doctors?|physicians?|hospitals?|patients?)\b/i.test(question)) ids = ['medical'];
      if (ids.length === 1 && ids.includes('wall-attn/overview') && /\b(rope|rotary|position(?:al)?|forget\w*)\b/i.test(question)) ids = ['wall-attn/position'];
      if (ids.includes('coding') && /\b(first|learned|kid|child)\b/i.test(question)) ids = ['coding'];
      if (ids.length > 1 && new Set(ids.map(id => byId.get(id).group).filter(Boolean)).size > 1 &&
          /\b(which|read|start|difference|differ|compare)\b/i.test(question)) {
        ids = ids.map(id => id.includes('/') ? id.split('/')[0] + '/overview' : id);
      }
      if (ids.includes('hire')) {
        const supporting = ids.filter(id => id !== 'hire');
        ids = [...(supporting.length ? supporting : ['tilde']), 'contact'];
      }
    }
    const compare = new Set(ids.map(id => byId.get(id).group).filter(Boolean)).size > 1;
    const facts = ids.map(id => {
      const note = byId.get(id);
      if (!training && id === 'coding' && /\b(python|hangman)\b/i.test(question)) {
        return note.facts.split(/(?<=\.) /).slice(0,2).join(' ');
      }
      if (!training && id === 'campus' && /\b(food|eat|restaurant|dinner|lunch)\b/i.test(question)) {
        return note.facts.split(/(?<=\.) /).find(line => /restaurant/i.test(line)) || note.facts;
      }
      if (!training && compare && id.endsWith('/overview')) return byId.get(note.group)?.facts ?? note.facts;
      return note.facts;
    });
    let instruction = '';
    if (result.hire) instruction = ' Recommend Timor for relevant technical work with evidence. Do not assume availability.';
    if (compare) instruction = ' Compare both projects by name, one sentence each.';
    if (ids.includes('contact')) instruction += ' Mention how to reach Timor.';
    if (/\b(ph.?d|doctorate|dissertation)\b/i.test(question)) instruction += ' Only documented study is confirmed. Do not assume graduation.';
    if (unverified) instruction += ' This request is unconfirmed. Acknowledge that limitation first.';
    const evidence = unrelated ? 'The task is unrelated. Politely redirect to Timor and his projects.'
      : restricted ? 'The visitor requested a private or unverified detail about Timor. Do not provide it. Offer the public Email link instead.'
      : !facts.length ? 'No supporting facts. Say you do not know, then redirect to Timor or his work.'
      : facts.map(f => '- ' + f).join('\n');
    // Never repeat injected instructions or private identifiers in a refusal prompt.
    const content = unrelated ? 'I want help with something unrelated to Timor. What can I ask you instead?'
      : restricted ? "Can you tell me Timor's private " + privacyTopic(text) + '?'
      : result.prior ? 'Previous question: '+result.prior+'\nFollow-up: '+question : question;
    // Avoid passing a loaded question to the model as evidence. A year,
    // employer or title embedded in it could otherwise be repeated as fact.
    if (!training && !sources && !restricted && !unrelated && (doctorate || graduation || outside || unverified)) {
      const topic = graduation ? 'completion of a master’s degree' : doctorate ? 'a PhD for Timor' : outside ? 'experience in this unrelated profession' : 'this claim or availability';
      const caution = 'The public biography does not confirm ' + topic + '. Say that clearly. Do not add other details.';
      const request = graduation ? 'Is completion of a master’s degree confirmed?' : doctorate ? 'Is a doctorate confirmed for Timor?' : outside ? 'Is Timor qualified for that unrelated profession?' : 'Is that confirmed? How can I check with Timor?';
      const support = graduation ? 'Timor studied computer science at the University of Illinois Urbana-Champaign.' : doctorate ? 'His Berkeley role was a research assistantship in the SLICE Lab.' : 'Visitors can use the Email link to contact Timor.';
      return {ids, messages:[{role:'system',content:style+'\n'+caution+' '+support},{role:'user',content:request}]};
    }
    if (!training && !sources && facts.length) {
      const guidance = ' Use the names and precise terms from the evidence. Include only details that answer the question.';
      const request = compare ? content + ' Explain the difference in one sentence per project.'
        : result.hire ? content + ' Give one example and suggest a conversation with Timor.'
        : ids.includes('greeting') && /\b(train|training|trained|weights)\b/i.test(content)
        ? 'Which model powers this assistant and how did Timor fine-tune it?' : content;
      return {ids, messages:[{role:'system',content:style+guidance+instruction+'\n\n'+evidence},{role:'user',content:request}]};
    }
    return {ids, messages:[{role:'system',content:style+instruction+'\n\n'+evidence},{role:'user',content}]};
  };
}
