import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameNow, steadyId, track } from '../src/track.js';

const element = (tag, { parent = -1, id = '', classes = [], text = '', box = [0, 0, 100, 40] } = {}) => ({ tag, parent, id, classes, ownText: text, text, box });
const page = (...elements) => ({ elements: elements.map((one, index) => ({ ...one, index })) });
/** The positions in each version of the element that is `index` in the last one. */
const path = (versions, index) => track(versions).find(({ seen }) => seen.at(-1).at === versions.length - 1 && seen.at(-1).index === index).seen.map((one) => one.index);

test('a renamed and restyled button is still the same button', () => {
  assert.deepEqual(path([
    page(element('button', { classes: ['btn'], text: 'Submit', box: [10, 10, 80, 30] })),
    page(element('button', { classes: ['btn', 'btn-primary'], text: 'Buy now', box: [12, 14, 120, 44] })),
  ], 0), [0, 0]);
});

test('an element keeps its history when it gets a new wrapper', () => {
  assert.deepEqual(path([
    page(element('h1', { text: '2048' })),
    page(element('div', { classes: ['heading'] }), element('h1', { parent: 0, classes: ['title'], text: '2048' })),
  ], 1), [0, 1]);
});

test('an element is picked up again after a version where the page was broken', () => {
  const button = element('button', { classes: ['pay'], text: 'Pay' });
  assert.deepEqual(path([page(button), page(element('pre', { text: 'Error: build failed' })), page(button)], 0), [0, 0]);
});

test('elements that swap places are followed by what they are, not where they are', () => {
  const save = { classes: ['save'], text: 'Save' }; const cancel = { classes: ['cancel'], text: 'Cancel' };
  const left = [0, 0, 80, 30]; const right = [100, 0, 80, 30];
  assert.deepEqual(path([
    page(element('button', { ...save, box: left }), element('button', { ...cancel, box: right })),
    page(element('button', { ...cancel, box: left }), element('button', { ...save, box: right })),
  ], 1), [0, 1]);
});

test('identical cells keep their own history', () => {
  const cells = [0, 1, 2].map((at) => element('div', { classes: ['cell'], box: [at * 120, 0, 100, 100] }));
  for (const at of [0, 1, 2]) assert.deepEqual(path([page(...cells), page(...cells)], at), [at, at]);
});

test('a new element does not take over the history of an unrelated one', () => {
  assert.deepEqual(path([
    page(element('p', { text: 'Join the numbers' })),
    page(element('p', { text: 'Join the numbers' }), element('a', { classes: ['restart'], text: 'New Game', box: [400, 300, 130, 40] })),
  ], 1), [1]);
});

test('ids that React makes up do not count, but the part a person wrote does', () => {
  const tab = (id, text, x) => element('button', { id, classes: ['tab'], text, box: [x, 0, 80, 30] });
  assert.deepEqual(path([
    page(tab('radix-:r1:-trigger-sales', 'Sales', 0), tab('radix-:r1:-trigger-team', 'Team', 90)),
    page(tab('radix-«r9»-trigger-team', 'People', 0), tab('radix-«r9»-trigger-sales', 'Revenue', 90)),
    page(tab('radix-_r_4_-trigger-team', 'People', 0), tab('radix-_r_4_-trigger-sales', 'Revenue', 90)),
  ], 1), [0, 1, 1]);
  assert.equal(steadyId('radix-:r0:'), '');
  assert.equal(steadyId('base-ui-_r_c_'), '');
  assert.equal(steadyId('root'), 'root');
});

test('the live page is only matched with what is surely the same', () => {
  const nav = element('a', { classes: ['nav'], text: 'Tasks', box: [0, 90, 200, 30] });
  const title = (text) => element('h1', { classes: ['title'], text, box: [240, 80, 300, 40] });
  const wrapper = () => element('main', { classes: ['page'], box: [240, 0, 1000, 900] });
  const captured = page(nav, title('Dashboard'), { ...wrapper(), text: 'Dashboard revenue sales' });
  const live = page({ ...wrapper(), text: 'Tasks todo backlog' }, title('Tasks'), nav);
  assert.deepEqual([...sameNow(captured.elements, live.elements)], [[2, 0]]);
});

test('hundreds of elements over hundreds of versions take seconds, not minutes', () => {
  const big = (shift) => page(...Array.from({ length: 300 }, (_, at) => element('div', { classes: ['flex', 'items-center', `gap-${at % 7}`], text: `row ${at}`, box: [(at % 10) * 120 + (at === 5 ? shift : 0), Math.floor(at / 10) * 30, 100, 24] })));
  const versions = Array.from({ length: 200 }, (_, at) => big(at % 9));
  const started = performance.now();
  assert.equal(track(versions).length, 300);
  assert.ok(performance.now() - started < 4000);
});

test('two big boxes with nothing in common are not the same, even when both are a flex column', () => {
  const nav = element('div', { classes: ['flex', 'flex-col', 'gap-4'], box: [0, 60, 230, 800] });
  const panel = element('div', { classes: ['flex', 'flex-col', 'space-y-4', 'p-2'], box: [272, 144, 984, 698] });
  assert.deepEqual(path([
    page({ ...nav, text: 'Dashboard Chats Partners' }),
    page({ ...nav, classes: ['menu'], text: 'Dashboard Chats Partners' }, { ...panel, text: 'Total revenue $45,231 Subscriptions' }),
  ], 1), [1]);
  const spaced = { ...nav, classes: ['space-y-4', 'py-4'] };
  assert.deepEqual(path([page({ ...spaced, text: 'Dashboard Chats Partners' }), page({ ...panel, classes: ['space-y-4'], text: 'Total revenue $45,231 Subscriptions' })], 0), [0]);
});
