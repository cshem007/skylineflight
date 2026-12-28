// The drone's language on its own: node tools/academy/test/script.mjs
import { createServer } from 'vite';
const v = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' }), S = await v.ssrLoadModule('/src/academy/code/script.ts');
let bad = 0; const eq = (name, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { bad++; console.log('FAIL', name, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const run = (t, front = () => 500) => { try { return [...S.run(S.parse(t), front)].map(s => `${s.op}${s.n ? ' ' + s.n : ''}`).join(', '); } catch (e) { if (!e.line) throw e; return `${e.line}: ${e.message}`; } };
eq('plain', run('takeoff()\nforward(100)\n# a note\n\nland()'), 'takeoff, forward 100, land');
eq('loop', run('for i in range(2):\n    forward(50)\n    turn_right(90)\nland()'), 'forward 50, turn_right 90, forward 50, turn_right 90, land');
eq('nested, names', run('x = 10\nfor i in range(2):\n  for j in range(2):\n    up(x + i * 10 + j)\n  x += 5'), 'up 10, up 11, up 25, up 26');
{ let d = 300; eq('while', run('while front() > 100:\n    forward(50)\nland()', () => (d -= 50) + 50), 'forward 50, forward 50, forward 50, forward 50, land'); }
eq('if else', run('if front() < 100 or not 1 == 1:\n    back(50)\nelse:\n    forward(50)'), 'forward 50');
eq('maths', run('forward(2 + 3 * (10 - 4) // 4)\nback(-3 % 10)\nwait(7 / 2)'), 'forward 6, back 7, wait 3.5');
for (const [t, want] of [
  ['foward(100)', '1: foward is not a command. Did you mean forward?'], ['takeoff', '1: takeoff needs brackets: takeoff()'], ['forward()', '1: How far? Put centimetres between the brackets: forward(100)'], ['forward(100', '1: A closing bracket ) is missing.'],
  ['for i in range(4)\n    up(10)', '1: A colon : is missing at the end of the for loop line.'], ['for i in range(4):\nup(10)', '1: The for loop is empty. Move the lines that belong to it in by 4 spaces.'], ['takeoff()\n  land()', '2: This line starts too far to the right. Only lines inside a loop or an if are moved in.'],
  ['forward(9000)', '1: forward(9000): the number must be from 5 to 600.'], ['forward(100cm)', '1: "100cm" is not a number. Numbers go without a unit.'], ['while 1 == 1:\n    x = 1', '2: This loop never ends, and the drone does nothing in it.'], ['forward(y)', '1: y has no value yet.'], ['if front() = 3:\n    land()', '1: To compare two values, write == (two equal signs).'],
  ['front()', '1: front() only measures. Use it in a while or an if.'], ['land(5)', '1: land() takes nothing between its brackets.'], ['else:\n    land()', '1: else needs an if right before it.'], ['forward(1 / 0)', '1: You can\'t divide by 0.'], ['constructor(1)', '1: constructor is not a command.'], ['forward(100) land()', '1: There is something extra at the end of this line.'], ['forward(100) $', '1: I can\'t read "$" here.'], ['repeat(4)', '1: repeat is not a command. Did you mean for?']
]) eq(t, run(t).replace(/^2(?=: This loop)/, '2'), want);
const t = 'takeoff()\nfor i in range(2):\n    forward(450)\n    while front() > 100:\n        turn_right(90)\nland()';
eq('to blocks and back', S.toText(S.toBlocks(S.parse(t))), t); eq('size', S.size(S.parse(t)), 6);
for (const x of ['x = 3\nland()', 'forward(2 * 3)', 'if 1:\n    land()']) { let m = ''; try { S.toBlocks(S.parse(x)); } catch (e) { m = e.message; } eq(`no block: ${x}`, /stays text/.test(m), true); }
await v.close(); console.log(bad ? `${bad} failed` : 'script: all passed'); process.exit(bad ? 1 : 0);
