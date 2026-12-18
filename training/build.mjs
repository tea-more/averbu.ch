import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createContext } from '../src/ask/context.js';

process.umask(0o077);
const input = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
const read = file => JSON.parse(readFileSync(join(input, file + '.json'), 'utf8'));
const sha = text => createHash('sha256').update(text).digest('hex');
const normalized = q => q.toLowerCase().replace(/[^a-z0-9+#]/g, '');
const protectedQuestions = new Set([...read('holdout'),...(existsSync(join(input,'final.json')) ? read('final') : [])].flatMap(item => item.questions).map(normalized));
for (const path of process.argv.slice(4)) {
  for (const line of readFileSync(path,'utf8').trim().split('\n')) {
    const q = line.split('\t')[1];
    if (q) protectedQuestions.add(normalized(q));
  }
}

const groups = { popcorn:'popcorn', 'wall-attn':'wall', nitrobrew:'nitrobrew', momoe:'momoe', 'sparse-attn':'sparsity' };
const profile = read('profile');
const bio = read('bio');
const notes = [], examples = [];
function addPairs(id, qa) {
  assert(qa?.length >= 3, 'Missing examples for ' + id);
  for (const [question, answer] of qa) examples.push({ questions:[question], answer, ids:id ? [id] : [] });
}
for (const id of profile.ids) {
  const omit = ['unknown','redirect'].includes(id);
  if (!omit) {
    const group = Object.values(groups).includes(id) ? id : undefined;
    notes.push({id, group, keys:profile.keys[id], aliases:profile.aliases[id], facts:profile.answers[id]});
  }
  addPairs(omit ? null : id, bio[id]);
}
for (const [file,group] of Object.entries(groups)) {
  const rows = read(file);
  assert(rows.some(row => row.id === 'overview'));
  for (const {id,title,lines,keys,facts,brief,qa} of rows) {
    assert(/^[a-z0-9-]+$/.test(id) && /^\d+-\d+$/.test(lines) && title && keys && facts);
    const topic = file + '/' + id;
    notes.push({id:topic, group, keys:title + ' ' + keys, facts:brief || facts});
    addPairs(topic, qa);
  }
}
for (const file of ['extra','synthesis','depth1','depth2','depth3']) {
  if (existsSync(join(input,file+'.json'))) examples.push(...read(file));
}
const allIds = new Set(notes.map(n => n.id));
assert.equal(notes.length, allIds.size);
const context = createContext(notes, {training:true});
const seen = new Set(), train = [], dev = [], misses = [];
let reserved = 0;
for (const {questions, ids, answer} of examples) {
  const key = normalized(questions.join(' '));
  assert(questions.length && questions.length <= 2 && key && answer.length > 4 && answer.length <= 600);
  assert(ids.every(id => allIds.has(id)), ids.join(','));
  if (questions.some(q => protectedQuestions.has(normalized(q)))) { reserved++; continue; }
  assert(!seen.has(key), 'Duplicate example ' + key);
  seen.add(key);
  const turns = questions.map(content => ({role:'user', content}));
  const found = context(turns).ids;
  if (ids.some(id => !found.includes(id))) misses.push([questions.join(' → '),ids.join(','),found.join(',')]);
  // Give examples their source even if retrieval misses. Mix the order so
  // the model learns to read past a plausible but irrelevant first passage.
  const digest = sha(key);
  const evidence = parseInt(digest[0],16) < 12 ? [...ids] :
    [...new Set([...ids,...found])].slice(0,Math.max(ids.length,2));
  if (evidence.length && parseInt(digest[1],16) < 7) evidence.push(evidence.shift());
  const {messages} = context(turns, ids.length ? evidence : []);
  // A privacy or redirection policy can map multiple phrasings to the
  // same safe model prompt. Keep identical prompts on the same side.
  const splitKey = sha(messages.at(-1).content);
  const split = parseInt(splitKey.slice(2,6),16) % 10 === 0 ? dev : train;
  split.push({messages,answer});
}
const dataset = JSON.stringify({train,dev});
// Retrieval edits can be reviewed and tested with the same trained adapter.
if (existsSync(join(input,'passages.json'))) {
  for (const [id, {terms, facts}] of Object.entries(read('passages'))) {
    const note = notes.find(n => n.id === id);
    assert(note, 'Unknown note ' + id);
    if (terms) note.keys += ' ' + terms;
    if (facts) note.facts = facts;
  }
}
const knowledge = JSON.stringify(notes);
// Additional private exclusions live outside the repository.
const blocked = join(input, 'restricted.pattern');
const sensitive = existsSync(blocked) ? new RegExp(readFileSync(blocked,'utf8').trim(),'i') : /[@<>]|https?:\/\//i;
assert(!sensitive.test(dataset+knowledge), 'Review sensitive details, contact data or markup');
assert(train.length > dev.length && dev.length >= 10);
const recipe = ['train.py','job.sh','requirements.txt','convert.sh'].map(file => readFileSync(new URL(file,import.meta.url),'utf8'));
const run = join(output,sha(JSON.stringify([dataset,...recipe])).slice(0,12));
mkdirSync(run, {recursive:true});
writeFileSync(join(run,'dataset.json'),dataset);
writeFileSync(join(run,'knowledge.json'),knowledge);
writeFileSync(join(run,'retrieval.tsv'),misses.map(row => row.join('\t')).join('\n'));
console.error({passages:notes.length, train:train.length, dev:dev.length, reserved, retrievalMisses:misses.length});
console.log(run);
